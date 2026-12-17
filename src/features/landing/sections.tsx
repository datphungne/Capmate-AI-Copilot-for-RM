import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Activity, ArrowRight, EyeOff, FileCheck2, Lock, PenLine, Radar, ShieldCheck } from 'lucide-react'
import { AdvisoryNotice } from '@/components/shared'
import { Button } from '@/components/ui'
import { BlurFade, NumberTicker } from '@/components/ui/magic'
import { BrandLogo } from './brand-logo'

export function SectionHead({ eyebrow, title, text }: { eyebrow: string; title: string; text?: string }) {
  return (
    <BlurFade inView className="max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent">
        {eyebrow}
      </p>
      <h2 className="mt-2 text-3xl font-display text-fg sm:text-4xl">{title}</h2>
      {text ? <p className="mt-3 text-base text-fg-muted">{text}</p> : null}
    </BlurFade>
  )
}

/* ------------------------------ workflow ------------------------------ */
const STEPS = [
  {
    icon: Radar,
    title: 'Phát hiện',
    text: 'Mỗi sáng 06:00 CapMate quét toàn bộ hồ sơ, tìm doanh nghiệp sắp hụt tiền và xếp P1, P2, P3 theo độ gấp.',
    detail: 'Hàng đợi có ngày tới hạn và khoản cần bù',
  },
  {
    icon: Activity,
    title: 'Chẩn đoán',
    text: 'Dự báo 26 tuần cho thấy tuần cạn tiền, khoảng cần bù và số ngày còn lại. Mỗi phương án đi qua 10 điều kiện.',
    detail: 'What-If chạy lại trong dưới 1 giây',
  },
  {
    icon: PenLine,
    title: 'Khuyến nghị và RM duyệt',
    text: 'Bản nháp trích dẫn số liệu có nguồn. RM sửa, ký, rồi khách mới thấy khuyến nghị trên cổng khách hàng.',
    detail: 'Chỉ là tư vấn, quyết định tín dụng vẫn do thẩm định',
  },
] as const

export function Workflow() {
  return (
    <ol className="mt-10 grid gap-4 md:grid-cols-3">
      {STEPS.map((s, i) => (
        <li key={s.title}>
          <BlurFade inView delay={i * 0.06} className="h-full">
            <div className="relative h-full rounded-card border border-border bg-panel p-5">
              <div className="flex items-center gap-3">
                <span className="grid size-10 place-items-center rounded-input bg-accent-soft text-accent-soft-fg">
                  <s.icon className="size-5" aria-hidden />
                </span>
                <span className="font-mono text-xs font-semibold text-fg-subtle">Bước {i + 1}/3</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-fg">{s.title}</h3>
              <p className="mt-2 text-sm text-fg-muted">{s.text}</p>
              <p className="mt-4 border-t border-border pt-3 text-xs font-medium text-fg">{s.detail}</p>
              {i < STEPS.length - 1 ? <ArrowRight className="absolute -right-3.5 top-1/2 z-10 hidden size-5 -translate-y-1/2 rounded-full bg-canvas text-fg-subtle md:block" aria-hidden /> : null}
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
    <div className="rounded-card border border-border bg-elevated p-4">
      <p className="font-mono text-3xl font-semibold tabular-nums text-fg">
        {value}
        {suffix ? <span className="text-fg-muted">{suffix}</span> : null}
      </p>
      <p className="mt-1 text-sm font-medium text-fg">{label}</p>
      <p className="mt-0.5 text-xs text-fg-subtle">{note}</p>
    </div>
  )
}

const SAFETY = [
  { icon: ShieldCheck, title: 'Chỉ là tư vấn', text: 'Mọi màn hình tư vấn đều ghi rõ đây không phải quyết định phê duyệt tín dụng.' },
  { icon: EyeOff, title: 'Ẩn danh tính khách hàng', text: 'Khách hàng chỉ hiện bằng mã như BIZ_7F3A. Không có tên, mã số thuế hay số tài khoản.' },
  { icon: Lock, title: 'Thu hồi là dừng ngay', text: 'Khi khách rút đồng ý, các phân tích dùng dữ liệu đó dừng và hồ sơ ghi lại sự kiện.' },
  { icon: FileCheck2, title: 'Nhật ký không sửa được', text: 'Mỗi thao tác của RM được ghi nối chuỗi băm để Quản trị rủi ro kiểm lại.' },
] as const

export function MetricsAndSafety() {
  return (
    <div className="mt-10 grid gap-6 lg:grid-cols-12">
      <BlurFade inView className="lg:col-span-7">
        <div className="grid grid-cols-2 gap-3">
          <Metric value={<NumberTicker value={1350} />} label="hồ sơ quét lúc 06:00" note="1.000 thị trường, 350 khách VPBank" />
          <Metric value={<NumberTicker value={50} />} suffix="/50" label="khớp dòng tiền" note="Đối chiếu 35.100 dòng theo tuần" />
          <Metric value={<NumberTicker value={684} />} suffix="/684" label="cờ điều kiện khớp" note="Kết quả 10 điều kiện trên mọi phương án" />
          <Metric value="< 1" suffix=" giây" label="chạy lại What-If" note="Tính tại chỗ, không gọi mô hình ngôn ngữ" />
        </div>
      </BlurFade>
      <ul className="grid gap-3 sm:grid-cols-2 lg:col-span-5 lg:grid-cols-1">
        {SAFETY.map((s, i) => (
          <li key={s.title}>
            <BlurFade inView delay={i * 0.05}>
              <div className="flex gap-3 rounded-card border border-border bg-panel p-3.5">
                <s.icon className="mt-0.5 size-5 shrink-0 text-accent" aria-hidden />
                <div>
                  <h3 className="text-sm font-semibold text-fg">{s.title}</h3>
                  <p className="mt-0.5 text-sm text-fg-muted">{s.text}</p>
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
      <div className="flex flex-col items-start justify-between gap-6 rounded-overlay border border-border bg-accent-soft p-6 sm:p-10 md:flex-row md:items-center">
        <div className="max-w-xl">
          <h2 className="text-2xl font-display text-accent-soft-fg sm:text-3xl">Xem một hồ sơ từ lúc phát hiện đến lúc RM ký.</h2>
          <p className="mt-2 text-sm text-accent-soft-fg/90">Chọn một trong 5 vai trò demo và vào thẳng, không cần đăng ký.</p>
        </div>
        <div className="flex flex-wrap gap-3">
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
      { label: 'Hàng đợi 06:00', to: '/login?next=/app/queue' },
      { label: 'Đăng ký tài khoản', to: '/register' },
      { label: 'Quên mật khẩu', to: '/forgot-password' },
    ],
  },
]

export function LandingFooter() {
  return (
    <footer className="border-t border-border bg-panel">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <BrandLogo />
            <p className="mt-3 max-w-sm text-sm text-fg-muted">Trợ lý dòng tiền cho RM doanh nghiệp SME: chẩn đoán khoảng hụt trước, rồi mới nói đến tài trợ.</p>
            <AdvisoryNotice compact className="mt-4 max-w-sm" />
          </div>
          <nav aria-label="Chân trang" className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            {FOOTER_COLS.map((col) => (
              <div key={col.title}>
                <h2 className="text-sm font-semibold text-fg">{col.title}</h2>
                <ul className="mt-3 space-y-2">
                  {col.links.map((l) => (
                    <li key={l.label}>
                      {l.hash ? (
                        <a href={l.to} className="text-sm text-fg-muted transition-colors hover:text-fg">
                          {l.label}
                        </a>
                      ) : (
                        <Link to={l.to} className="text-sm text-fg-muted transition-colors hover:text-fg">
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
        <p className="mt-10 border-t border-border pt-5 text-xs text-fg-subtle">Dữ liệu tổng hợp mô phỏng ngày 03/12/2026. Mọi khách hàng hiển thị bằng mã đã ẩn danh.</p>
      </div>
    </footer>
  )
}
