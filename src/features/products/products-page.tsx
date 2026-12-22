import { businessName } from '@/data/business-names'
import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router'
import { ArrowDownAZ, ArrowUpAZ, ChevronLeft, ChevronRight, PackageSearch } from 'lucide-react'
import { DataToolbar, FactChip, PageHeader } from '@/components/shared'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Skeleton,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui'
import { DEMO_CASE_IDS, type DemoCaseId } from '@/data/cases'
import { CATALOGUE, groupLabel } from '@/data/catalogue'
import type { CollateralRequirement, FundingSource, Product, TargetSegment } from '@/data/types'
import { analyzeCase } from '@/engine/analyze'
import type { Fact } from '@/engine/types'
import { usePortfolio } from '@/hooks/usePortfolio'
import { simulateLatency } from '@/lib/persist'
import { formatPct, formatVnd } from '@/lib/format'

const PAGE_SIZE = 10
const nf = new Intl.NumberFormat('vi-VN')

const COLLATERAL_LABEL: Record<CollateralRequirement, string> = {
  khong: 'Không cần tài sản bảo đảm',
  cung: 'Bắt buộc tài sản bảo đảm',
  hang_ton: 'Thế chấp hàng tồn kho',
  dat_nong_nghiep: 'Thế chấp đất nông nghiệp',
  tuy_chon: 'Tuỳ chọn',
}
const SEGMENT_LABEL: Record<TargetSegment, string> = { doanh_nghiep: 'Doanh nghiệp', ho_kinh_doanh: 'Hộ kinh doanh', all: 'Mọi nhóm' }
const SOURCE_LABEL: Record<FundingSource, string> = {
  han_muc_hien_huu: 'Hạn mức hiện hữu',
  khoan_phai_thu: 'Khoản phải thu',
  don_hang: 'Đơn hàng',
  chung_tu_xuat: 'Chứng từ xuất khẩu',
  san_tmdt: 'Doanh thu sàn TMĐT',
  tsbd_cung: 'Tài sản bảo đảm',
  hang_ton_hoac_tsbd: 'Hàng tồn kho hoặc tài sản bảo đảm',
  nong_san: 'Nông sản',
  chuoi_cung_ung: 'Chuỗi cung ứng',
  tin_chap: 'Tín chấp',
  tin_chap_co_dieu_kien: 'Tín chấp có điều kiện',
}

type SortKey = 'name' | 'rate' | 'cap' | 'days'
const SORT_LABEL: Record<SortKey, string> = { name: 'Tên sản phẩm', rate: 'Lãi suất', cap: 'Hạn mức tối đa', days: 'Số ngày giải ngân' }

interface Filters {
  search: string
  scope: 'all' | 'thi_truong' | 'tu_van_vpbank'
  group: string
  segment: 'all' | TargetSegment
  collateral: 'all' | 'yes' | 'no'
  sort: SortKey
  desc: boolean
}
const INITIAL: Filters = { search: '', scope: 'all', group: 'all', segment: 'all', collateral: 'all', sort: 'name', desc: false }

function productFact(p: Product, key: string, label: string, value: number, unit: Fact['unit'], formula: string): Fact {
  return { id: `F-CAT-${p.id}-${key}`, value, unit, label: `${p.name}: ${label}`, source: 'Tier A', formula }
}

const rateText = (p: Product): string => (p.rateMin === p.rateMax ? formatPct(p.rateMin, 1) : `${formatPct(p.rateMin, 1)} – ${formatPct(p.rateMax, 1)}`)
const capText = (p: Product): string => (p.capVnd > 0 ? formatVnd(p.capVnd, { compact: true }) : 'Theo hạn mức có sẵn')

function applyFilters(list: readonly Product[], f: Filters): Product[] {
  const q = f.search.trim().toLowerCase()
  const out = list.filter((p) => {
    if (q && !`${p.id} ${p.name} ${p.lender} ${groupLabel(p.group)}`.toLowerCase().includes(q)) return false
    if (f.scope !== 'all' && p.scope !== f.scope) return false
    if (f.group !== 'all' && p.group !== f.group) return false
    if (f.segment !== 'all' && p.segment !== f.segment) return false
    if (f.collateral === 'yes' && p.collateral === 'khong') return false
    if (f.collateral === 'no' && p.collateral !== 'khong') return false
    return true
  })
  const dir = f.desc ? -1 : 1
  const by: Record<SortKey, (p: Product) => number | string> = { name: (p) => p.name, rate: (p) => p.rateMin, cap: (p) => (p.capVnd > 0 ? p.capVnd : Number.MAX_SAFE_INTEGER), days: (p) => p.disbursementDays }
  return out.sort((a, b) => {
    const x = by[f.sort](a)
    const y = by[f.sort](b)
    const c = typeof x === 'string' && typeof y === 'string' ? x.localeCompare(y, 'vi') : Number(x) - Number(y)
    return c !== 0 ? c * dir : a.id.localeCompare(b.id)
  })
}

/* ---------------- usage in demo cases ---------------- */

interface Usage {
  caseId: DemoCaseId
  token: string
  inScope: boolean
  rank: number | null
  note: string
}

function ProductSheet({ product, onClose }: { product: Product | null; onClose: () => void }) {
  const portfolio = usePortfolio()
  const usage = useMemo<Usage[] | null>(() => {
    if (!product || portfolio.status !== 'ready') return null
    const out: Usage[] = []
    for (const id of DEMO_CASE_IDS) {
      const sme = portfolio.data.smes.find((s) => s.id === id)
      if (!sme) continue
      const ev = analyzeCase(sme, { products: portfolio.data.prods }).ranking.find((r) => r.productId === product.id)
      if (!ev) continue
      out.push({
        caseId: id,
        token: businessName(id),
        inScope: ev.inScope,
        rank: ev.rank,
        note: !ev.inScope ? 'Ngoài phạm vi tư vấn của hồ sơ' : ev.rank !== null ? `Xếp hạng ${ev.rank}` : ev.overall === 'FAIL' ? `Không đủ điều kiện: ${ev.block?.reason ?? 'xem chi tiết hồ sơ'}` : 'Chưa xếp hạng',
      })
    }
    return out
  }, [product, portfolio])

  return (
    <Sheet open={product !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-[min(36rem,94vw)]">
        {product ? (
          <>
            <SheetHeader>
              <SheetTitle>{product.name}</SheetTitle>
              <SheetDescription>
                <span className="font-mono">{product.id}</span> · {product.lender}
              </SheetDescription>
            </SheetHeader>
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto pr-1">
              <p className="text-sm">{product.description}</p>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                <Term label="Lãi suất năm">
                  <span className="font-figure tabular-nums">{rateText(product)}</span> <FactChip fact={productFact(product, 'RATE', 'lãi suất tối thiểu', product.rateMin, 'ratio', 'Danh mục sản phẩm 03/12/2026')} />
                  <span className="block text-2xs text-fg-muted">{product.rateBasis}</span>
                </Term>
                <Term label="Phí khoản vay">
                  <span className="font-figure tabular-nums">{formatPct(product.feePct, 2)}</span> <FactChip fact={productFact(product, 'FEE', 'phí khoản vay', product.feePct, 'ratio', 'Danh mục sản phẩm 03/12/2026')} />
                </Term>
                <Term label="Hạn mức tối đa">
                  <span className="font-figure tabular-nums">{capText(product)}</span> <FactChip fact={productFact(product, 'CAP', 'hạn mức tối đa', product.capVnd, 'VND', 'Danh mục sản phẩm 03/12/2026')} />
                </Term>
                <Term label="Giải ngân">
                  <span className="font-figure tabular-nums">{product.disbursementDays} ngày</span> <FactChip fact={productFact(product, 'DAYS', 'số ngày giải ngân', product.disbursementDays, 'days', 'Danh mục sản phẩm 03/12/2026')} />
                </Term>
                <Term label="Kỳ hạn tối đa">
                  <span className="font-figure tabular-nums">{product.maxTenorDays} ngày</span>
                </Term>
                <Term label="Tỷ lệ ứng trước">
                  <span className="font-figure tabular-nums">{formatPct(product.advanceRate, 0)}</span>
                </Term>
                <Term label="Nguồn tài sản">{SOURCE_LABEL[product.source]}</Term>
                <Term label="Tài sản bảo đảm">{COLLATERAL_LABEL[product.collateral]}</Term>
                <Term label="Phạm vi">{product.scope === 'tu_van_vpbank' ? 'Tư vấn VPBank' : 'Nhiều ngân hàng'}</Term>
                <Term label="Đối tượng">{SEGMENT_LABEL[product.segment]}</Term>
                <Term label="CIC tối đa">Nhóm {product.maxCic}</Term>
                <Term label="Hoạt động tối thiểu">{product.minMonths} tháng</Term>
                <Term label="Doanh thu tối thiểu">
                  <span className="font-figure tabular-nums">{product.minRevenueVnd > 0 ? formatVnd(product.minRevenueVnd, { compact: true }) : 'Không yêu cầu'}</span>
                </Term>
                <Term label="Ngành áp dụng">{product.industries === 'all' ? 'Mọi ngành' : `${product.industries.length} ngành`}</Term>
              </dl>
              {product.requiresScf || product.simulated ? (
                <div className="flex flex-wrap gap-2">
                  {product.requiresScf ? <Badge variant="info">Cần chương trình chuỗi cung ứng</Badge> : null}
                  {product.simulated ? <Badge variant="warning">Nhà cung cấp mô phỏng</Badge> : null}
                </div>
              ) : null}

              <section aria-labelledby="usage-h" className="space-y-2">
                <h3 id="usage-h" className="text-sm font-semibold">
                  Dùng ở hồ sơ nào
                </h3>
                {usage === null ? (
                  <Skeleton className="h-24 rounded-card" />
                ) : usage.length === 0 ? (
                  <p className="text-sm text-fg-muted">Sản phẩm này chưa xuất hiện trong bảng xếp hạng của hồ sơ mẫu nào.</p>
                ) : (
                  <ul className="space-y-2">
                    {usage.map((u) => (
                      <li key={u.caseId} className="flex items-center justify-between gap-3 rounded-input border border-border-subtle bg-surface p-2.5 text-sm">
                        <div className="min-w-0">
                          <Link to={`/app/cases/${u.caseId}?tab=evaluate`} state={{ from: '/app/queue' }} className="font-mono font-semibold text-accent underline-offset-4 hover:underline">
                            {u.caseId}
                          </Link>
                          <span className="ml-2 text-2xs text-fg-muted">{u.token}</span>
                          <p className="truncate text-xs text-fg-muted" title={u.note}>
                            {u.note}
                          </p>
                        </div>
                        {u.rank !== null ? <Badge variant="success">#{u.rank}</Badge> : <Badge variant="neutral">{u.inScope ? 'Không xếp hạng' : 'Ngoài phạm vi'}</Badge>}
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}

function Term({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-2xs text-fg-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  )
}

/* ---------------- page ---------------- */

type Load = 'loading' | 'ready' | 'error'

export function ProductsPage() {
  const [load, setLoad] = useState<Load>('loading')
  const [attempt, setAttempt] = useState(0)
  const [filters, setFilters] = useState<Filters>(INITIAL)
  const [page, setPage] = useState(0)
  const [selected, setSelected] = useState<Product | null>(null)

  useEffect(() => {
    let alive = true
    simulateLatency(350).then(
      () => alive && setLoad('ready'),
      () => alive && setLoad('error'),
    )
    return () => {
      alive = false
    }
  }, [attempt])

  const groups = useMemo(() => [...new Set(CATALOGUE.map((p) => p.group))], [])
  const rows = useMemo(() => applyFilters(CATALOGUE, filters), [filters])
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const safePage = Math.min(page, pages - 1)
  const visible = rows.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE)
  const activeCount = (filters.scope !== 'all' ? 1 : 0) + (filters.group !== 'all' ? 1 : 0) + (filters.segment !== 'all' ? 1 : 0) + (filters.collateral !== 'all' ? 1 : 0)

  const patch = (p: Partial<Filters>) => {
    setFilters((f) => ({ ...f, ...p }))
    setPage(0)
  }
  const reset = () => {
    setFilters(INITIAL)
    setPage(0)
  }
  const onRowKey = (e: KeyboardEvent<HTMLTableRowElement>, p: Product) => {
    if (e.target !== e.currentTarget) return
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      setSelected(p)
    }
  }

  const header = <PageHeader eyebrow="Danh mục" title="Sản phẩm tài trợ" description={`${CATALOGUE.length} sản phẩm vốn lưu động. Cập nhật ngày 03/12/2026.`} />

  if (load === 'loading')
    return (
      <div className="space-y-6">
        {header}
        <div className="space-y-3" aria-busy="true" aria-label="Đang tải danh mục sản phẩm">
          <Skeleton className="h-12 rounded-card" />
          <Skeleton className="h-96 rounded-card" />
        </div>
      </div>
    )
  if (load === 'error')
    return (
      <div className="space-y-6">
        {header}
        <ErrorState
          title="Không tải được danh mục"
          description="Kiểm tra kết nối rồi thử lại."
          onRetry={() => {
            setLoad('loading')
            setAttempt((n) => n + 1)
          }}
        />
      </div>
    )

  return (
    <div className="space-y-6">
      {header}
      <DataToolbar
        searchValue={filters.search}
        onSearchChange={(v) => patch({ search: v })}
        searchPlaceholder="Tên, mã sản phẩm hoặc nhà cung cấp"
        searchLabel="Tìm sản phẩm"
        activeFilterCount={activeCount}
        onClearFilters={reset}
        resultSummary={`${rows.length} / ${CATALOGUE.length} sản phẩm`}
        filters={
          <>
            <Select value={filters.scope} onValueChange={(v) => patch({ scope: v as Filters['scope'] })}>
              <SelectTrigger aria-label="Lọc theo phạm vi" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Mọi phạm vi</SelectItem>
                <SelectItem value="thi_truong">Thị trường</SelectItem>
                <SelectItem value="tu_van_vpbank">VPBank</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filters.group} onValueChange={(v) => patch({ group: v })}>
              <SelectTrigger aria-label="Lọc theo nhóm sản phẩm" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Mọi nhóm sản phẩm</SelectItem>
                {groups.map((g) => (
                  <SelectItem key={g} value={g}>
                    {groupLabel(g)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={filters.segment} onValueChange={(v) => patch({ segment: v as Filters['segment'] })}>
              <SelectTrigger aria-label="Lọc theo đối tượng" className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Mọi đối tượng</SelectItem>
                <SelectItem value="doanh_nghiep">Doanh nghiệp</SelectItem>
                <SelectItem value="ho_kinh_doanh">Hộ kinh doanh</SelectItem>
              </SelectContent>
            </Select>
            <Select value={filters.collateral} onValueChange={(v) => patch({ collateral: v as Filters['collateral'] })}>
              <SelectTrigger aria-label="Lọc theo tài sản bảo đảm" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Có hoặc không tài sản bảo đảm</SelectItem>
                <SelectItem value="yes">Cần tài sản bảo đảm</SelectItem>
                <SelectItem value="no">Không cần tài sản bảo đảm</SelectItem>
              </SelectContent>
            </Select>
          </>
        }
        actions={
          <div className="flex items-center gap-1">
            <Select value={filters.sort} onValueChange={(v) => patch({ sort: v as SortKey })}>
              <SelectTrigger aria-label="Sắp xếp theo" className="w-52">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(SORT_LABEL) as SortKey[]).map((k) => (
                  <SelectItem key={k} value={k}>
                    Sắp xếp: {SORT_LABEL[k]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button variant="outline" size="icon" aria-label={filters.desc ? 'Đang sắp xếp giảm dần, bấm để tăng dần' : 'Đang sắp xếp tăng dần, bấm để giảm dần'} onClick={() => patch({ desc: !filters.desc })}>
              {filters.desc ? <ArrowUpAZ aria-hidden /> : <ArrowDownAZ aria-hidden />}
            </Button>
          </div>
        }
      />

      {rows.length === 0 ? (
        <EmptyState icon={PackageSearch} title="Không có sản phẩm phù hợp" description="Thử nới bộ lọc hoặc xoá từ khoá tìm kiếm." actionLabel="Xoá bộ lọc" onAction={reset} />
      ) : (
        <>
          <TooltipProvider delayDuration={200}>
            <div className="overflow-x-auto rounded-card border border-border-subtle bg-surface-raised">
              <Table className="min-w-[52rem]">
                <TableHeader>
                  <TableRow>
                    <TableHead scope="col">Sản phẩm</TableHead>
                    <TableHead scope="col">Nhóm</TableHead>
                    <TableHead scope="col">Phạm vi</TableHead>
                    <TableHead scope="col" className="text-right">Lãi suất</TableHead>
                    <TableHead scope="col" className="text-right">Hạn mức tối đa</TableHead>
                    <TableHead scope="col" className="text-right">Giải ngân</TableHead>
                    <TableHead scope="col">TSBĐ</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visible.map((p) => (
                    <TableRow
                      key={p.id}
                      tabIndex={0}
                      aria-label={`Xem chi tiết sản phẩm ${p.name}`}
                      onClick={() => setSelected(p)}
                      onKeyDown={(e) => onRowKey(e, p)}
                      className="cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
                    >
                      <TableCell>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <span className="block max-w-56 truncate font-medium">{p.name}</span>
                          </TooltipTrigger>
                          <TooltipContent className="max-w-sm">{p.name}</TooltipContent>
                        </Tooltip>
                        <span className="block font-mono text-2xs text-fg-muted">
                          {p.id} · {p.lender}
                        </span>
                      </TableCell>
                      <TableCell>
                        <span className="block max-w-40 truncate text-sm" title={groupLabel(p.group)}>
                          {groupLabel(p.group)}
                        </span>
                      </TableCell>
                      <TableCell>
                        <Badge variant={p.scope === 'tu_van_vpbank' ? 'secondary' : 'outline'}>{p.scope === 'tu_van_vpbank' ? 'VPBank' : 'Nhiều ngân hàng'}</Badge>
                      </TableCell>
                      <TableCell numeric>
                        {rateText(p)} <FactChip fact={productFact(p, 'RATE', 'lãi suất tối thiểu', p.rateMin, 'ratio', 'Danh mục sản phẩm 03/12/2026')} />
                      </TableCell>
                      <TableCell numeric>
                        {capText(p)} <FactChip fact={productFact(p, 'CAP', 'hạn mức tối đa', p.capVnd, 'VND', 'Danh mục sản phẩm 03/12/2026')} />
                      </TableCell>
                      <TableCell numeric>
                        {p.disbursementDays} ngày <FactChip fact={productFact(p, 'DAYS', 'số ngày giải ngân', p.disbursementDays, 'days', 'Danh mục sản phẩm 03/12/2026')} />
                      </TableCell>
                      <TableCell>
                        <span className="block max-w-32 truncate text-sm" title={COLLATERAL_LABEL[p.collateral]}>
                          {p.collateral === 'khong' ? 'Không cần' : COLLATERAL_LABEL[p.collateral]}
                        </span>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </TooltipProvider>
          <nav aria-label="Phân trang" className="flex items-center justify-between gap-3 text-sm">
            <p className="text-fg-muted tabular-nums" aria-live="polite">
              {safePage * PAGE_SIZE + 1}-{Math.min(rows.length, (safePage + 1) * PAGE_SIZE)} / {nf.format(rows.length)} sản phẩm
            </p>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} aria-label="Trang trước">
                <ChevronLeft aria-hidden />
              </Button>
              <span className="font-figure tabular-nums">
                {safePage + 1} / {pages}
              </span>
              <Button variant="outline" size="sm" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} aria-label="Trang sau">
                <ChevronRight aria-hidden />
              </Button>
            </div>
          </nav>
        </>
      )}

      <ProductSheet product={selected} onClose={() => setSelected(null)} />
    </div>
  )
}
