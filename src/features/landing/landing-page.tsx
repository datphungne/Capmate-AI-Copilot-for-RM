import { Link } from 'react-router'
import { Button } from '@/components/ui'
import { BlurFade } from '@/components/ui/magic'
import { Bento } from './bento'
import { HeroPreview } from './hero-preview'
import { LandingNav } from './landing-nav'
import { CtaBand, LandingFooter, MetricsAndSafety, SectionHead, Workflow } from './sections'

const SECTION = 'mx-auto max-w-6xl scroll-mt-16 px-4 py-14 sm:px-6 lg:py-24'

export function LandingPage() {
  return (
    <>
      <LandingNav />
      <main id="main">
        <section aria-labelledby="hero-title">
          <div className="mx-auto grid max-w-6xl items-center gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:gap-12 lg:py-16">
            <BlurFade className="lg:col-span-5">
              <h1 id="hero-title" className="text-balance text-4xl font-display text-fg lg:text-[2.75rem] lg:leading-[1.1]">
                Biết trước khi tiền cạn, để kịp xoay xở.
              </h1>
              <p className="mt-4 max-w-md text-base leading-relaxed text-fg-muted sm:text-lg">
                CapMate dự báo dòng tiền 26 tuần của doanh nghiệp nhỏ và gợi ý cách bù phần thiếu. Chuyên viên ngân hàng xem lại rồi mới gửi cho bạn.
              </p>
              <div className="mt-6 flex flex-col gap-3 sm:flex-row">
                <Button asChild size="lg">
                  <Link to="/login">Dùng thử demo</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a href="#xem-thu">Xem thử sản phẩm</a>
                </Button>
              </div>
              <p className="mt-4 text-sm leading-relaxed text-fg-subtle">Bản demo dùng dữ liệu mô phỏng · Không cần cài đặt · Chưa phải cam kết cho vay</p>
            </BlurFade>
            <BlurFade delay={0.06} className="lg:col-span-7">
              <div id="xem-thu" className="scroll-mt-20">
                <HeroPreview />
              </div>
            </BlurFade>
          </div>
        </section>

        <section id="tinh-nang" className={SECTION}>
          <SectionHead eyebrow="Tính năng" title="Con số nào cũng có nguồn, tư vấn nào cũng có người ký." text="Các phần dưới đây bấm thử được, chạy trên dữ liệu mô phỏng." />
          <div className="mt-10">
            <Bento />
          </div>
        </section>

        <section id="cach-hoat-dong" className="scroll-mt-16 border-y border-border-subtle bg-surface-raised">
          <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6 lg:py-24">
            <SectionHead eyebrow="Cách hoạt động" title="Từ cảnh báo đến khuyến nghị trong ba bước." />
            <Workflow />
          </div>
        </section>

        <section id="an-toan" className={SECTION}>
          <SectionHead eyebrow="An toàn" title="Đã kiểm tra kỹ, dữ liệu có rào chắn." text="Bộ tính toán được đối chiếu với kết quả kiểm độc lập trên dữ liệu ngày 03/12/2026." />
          <MetricsAndSafety />
        </section>

        <section className="mx-auto max-w-6xl px-4 pb-14 sm:px-6 lg:pb-24">
          <CtaBand />
        </section>
      </main>
      <LandingFooter />
    </>
  )
}
