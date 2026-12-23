import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Activity, EyeOff, FileCheck2, Lock, PenLine, Radar, ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui'
import { BlurFade, NumberTicker } from '@/components/ui/magic'
import { BrandLogo } from './brand-logo'

export function SectionHead({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <BlurFade inView className="max-w-2xl">
      <p className="text-sm font-semibold text-fg-subtle">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-display text-fg sm:text-4xl">{title}</h2>
      {text ? <p className="mt-3 text-base leading-relaxed text-fg-muted">{text}</p> : null}
    </BlurFade>
  )
}

/* ------------------------------ workflow ------------------------------ */
const STEPS = [
  {
    icon: Radar,
    title: 'Báo sớm',
    text: 'Mỗi sáng CapMate quét toàn bộ hồ sơ, tìm doanh nghiệp sắp thiếu tiền và xếp ai gấp nhất lên đầu.',
    detail: 'Thấy ngay hạn trả và số tiền cần chuẩn bị',
  },
  {
    icon: Activity,
    title: 'Cho thấy rõ',
    text: 'Biểu đồ 26 tuần cho biết tuần nào hết tiền, còn bao nhiêu ngày. Mỗi phương án đều được kiểm tra điều kiện trước.',
    detail: 'Thử một tình huống mới trong chưa đầy 1 giây',
  },
  {
    icon: PenLine,
    title: 'Chuyên viên xem rồi mới gửi',
    text: 'Con số nào cũng xem được nguồn. Chuyên viên của bạn đọc, sửa và ký, sau đó bạn mới nhận tư vấn.',
    detail: 'Đây là tư vấn, quyết định cho vay do bộ phận thẩm định',
  },
] as const

export function Workflow() {
  return (
    <ol className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
      {STEPS.map((s, i) => (
        <li key={s.title}>
          <BlurFade inView delay={i * 0.05} className="h-full">
            <div className="h-full rounded-card border border-border-subtle bg-surface-raised p-5 sm:p-6">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-input bg-surface-sunken text-fg">
                  <s.icon className="size-5" aria-hidden />
                </span>
                <span className="text-sm font-medium text-fg-subtle">Bước {i + 1}</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold tracking-tight text-fg">{s.title}</h3>
              <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">{s.text}</p>
              <p className="mt-4 border-t border-border-subtle pt-3 text-sm text-fg">{s.detail}</p>
            </div>
          </BlurFade>
        </li>
      ))}
    </ol>
  )
}

/* ------------------------------ metrics + safety ------------------------------ */
function Metric({ value, suffix, label, note }: { value: ReactNode; suffix?: string; label: string; note: string }) {
  return (
    <div className="rounded-card border border-border-subtle bg-surface-raised p-4 sm:p-5">
      <p className="font-figure text-2xl font-semibold tabular-nums text-fg sm:text-3xl">
        {value}
        {suffix ? <span className="text-fg-subtle">{suffix}</span> : null}
      </p>
      <p className="mt-1 text-[15px] font-medium leading-snug text-fg">{label}</p>
      <p className="mt-1 text-xs leading-relaxed text-fg-muted">{note}</p>
    </div>
  )
}

const SAFETY = [
  { icon: ShieldCheck, title: 'Chỉ là tư vấn', text: 'Mọi màn hình tư vấn đều ghi rõ đây không phải quyết định duyệt vay.' },
  { icon: EyeOff, title: 'Giấu danh tính với AI', text: 'AI và nhật ký chỉ thấy mã như BIZ_7F3A, không thấy tên, mã số thuế hay số tài khoản.' },
  { icon: Lock, title: 'Thu hồi là dừng ngay', text: 'Khi bạn rút đồng ý, các phân tích dùng dữ liệu đó dừng lại và được ghi vào hồ sơ.' },
  { icon: FileCheck2, title: 'Mọi thao tác đều có dấu vết', text: 'Việc chuyên viên làm trên hồ sơ được ghi lại, không sửa được, để bộ phận kiểm soát xem lại.' },
] as const

export function MetricsAndSafety() {
  return (
    <div className="mt-10 grid gap-8 lg:grid-cols-12 lg:gap-10">
      <BlurFade inView className="lg:col-span-6">
        <div className="grid grid-cols-2 gap-3 sm:gap-4">
          <Metric value={<NumberTicker value={374} />} label="hồ sơ trong phạm vi quét mỗi sáng" note="Mô phỏng: 350 khách VPBank và 24 khách thị trường chuyên viên đã nhận" />
          <Metric value={<NumberTicker value={50} />} suffix="/50" label="dự báo khớp kiểm tra độc lập" note="Đối chiếu 35.100 dòng số liệu theo tuần" />
          <Metric value={<NumberTicker value={684} />} suffix="/684" label="kết quả kiểm điều kiện khớp" note="Trên mọi sản phẩm vay trong danh mục" />
          <Metric value="< 1" suffix=" giây" label="để thử lại một tình huống" note="Tính ngay trên máy, không dùng mô hình ngôn ngữ" />
        </div>
      </BlurFade>
      <ul className="grid gap-3 sm:grid-cols-2 lg:col-span-6 lg:grid-cols-1 lg:gap-4">
        {SAFETY.map((s, i) => (
          <li key={s.title}>
            <BlurFade inView delay={i * 0.04} className="h-full">
              <div className="flex h-full gap-3 rounded-card border border-border-subtle bg-surface-raised p-4">
                <s.icon className="mt-0.5 size-5 shrink-0 text-fg-muted" aria-hidden />
                <div>
                  <h3 className="text-[15px] font-semibold text-fg">{s.title}</h3>
                  <p className="mt-0.5 text-sm leading-relaxed text-fg-muted">{s.text}</p>
                </div>
              </div>
            </BlurFade>
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ------------------------------ CTA + footer ------------------------------ */
export function CtaBand() {
  return (
    <BlurFade inView>
      <div className="flex flex-col items-start justify-between gap-6 rounded-overlay border border-border-subtle bg-surface-raised p-6 sm:p-10 md:flex-row md:items-center">
        <div className="max-w-xl">
          <h2 className="text-2xl font-display text-fg sm:text-3xl">Xem một hồ sơ từ lúc báo sớm đến lúc chuyên viên ký.</h2>
          <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">Chọn một trong 5 vai trò demo và vào thẳng, không cần đăng ký.</p>
        </div>
        <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
          <Button asChild size="lg">
            <Link to="/login">Dùng thử demo</Link>
          </Button>
          <Button asChild size="lg" variant="outline">
            <Link to="/register">Tạo tài khoản</Link>
          </Button>
        </div>
      </div>
    </BlurFade>
  )
}

const FOOTER_COLS: readonly { title: string; links: readonly { label: string; to: string; hash?: boolean }[] }[] = [
  {
    title: 'Sản phẩm',
    links: [
      { label: 'Tính năng', to: '#tinh-nang', hash: true },
      { label: 'Cách hoạt động', to: '#cach-hoat-dong', hash: true },
      { label: 'Bản xem thử', to: '#xem-thu', hash: true },
      { label: 'Dùng thử demo', to: '/login' },
    ],
  },
  {
    title: 'An toàn dữ liệu',
    links: [
      { label: 'Nguyên tắc an toàn', to: '#an-toan', hash: true },
      { label: 'Đồng ý chia sẻ dữ liệu', to: '/login?next=/app/portal/consent' },
      { label: 'Nhật ký kiểm toán', to: '/login?next=/app/audit' },
    ],
  },
  {
    title: 'Tài nguyên',
    links: [
      { label: 'Danh mục 25 sản phẩm', to: '/login?next=/app/products' },
      { label: 'Ưu tiên hôm nay', to: '/login?next=/app/queue' },
      { label: 'Đăng ký tài khoản', to: '/register' },
      { label: 'Quên mật khẩu', to: '/forgot-password' },
    ],
  },
]

export function LandingFooter() {
  return (
    <footer className="border-t border-border-subtle bg-surface-raised">
      <div className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <BrandLogo />
            <p className="mt-3 max-w-sm text-[15px] leading-relaxed text-fg-muted">Báo sớm khi doanh nghiệp nhỏ sắp thiếu tiền, rồi mới gợi ý cách xoay xở.</p>
          </div>
          <nav aria-label="Chân trang" className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            {FOOTER_COLS.map((col) => (
              <div key={col.title}>
                <h2 className="text-sm font-semibold text-fg">{col.title}</h2>
                <ul className="mt-2 sm:mt-3 sm:space-y-2">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.hash ? (
                        <a href={l.to} className="inline-flex min-h-11 items-center text-[15px] text-fg-muted transition-colors hover:text-fg sm:min-h-0">
                          {l.label}
                        </a>
                      ) : (
                        <Link to={l.to} className="inline-flex min-h-11 items-center text-[15px] text-fg-muted transition-colors hover:text-fg sm:min-h-0">
                          {l.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </div>
        <p className="mt-10 border-t border-border-subtle pt-5 text-xs text-fg-subtle">Dữ liệu mô phỏng ngày 03/12/2026. Doanh nghiệp chỉ hiện bằng mã đã ẩn danh.</p>
      </div>
    </footer>
  )
}
