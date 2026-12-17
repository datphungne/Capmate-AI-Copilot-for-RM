import { Link } from 'react-router'
import { ShieldCheck } from 'lucide-react'
import { Button } from '@/components/ui'
import { BlurFade } from '@/components/ui/magic'
import { Bento } from './bento'
import { HeroPreview } from './hero-preview'
import { LandingNav } from './landing-nav'
import { CtaBand, LandingFooter, MetricsAndSafety, SectionHead, Workflow } from './sections'

export function LandingPage() {
  return (
    <>
      <LandingNav />
      <main id="main">
        <section aria-labelledby="hero-title" className="relative overflow-hidden border-b border-border">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 opacity-60 [mask-image:radial-gradient(ellipse_at_70%_30%,#000,transparent_75%)]"
            style={{ backgroundImage: 'radial-gradient(var(--border-subtle) 1px, transparent 1px)', backgroundSize: '20px 20px' }}
          />
          <div className="relative mx-auto grid max-w-7xl items-center gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:gap-10 lg:py-12">
            <BlurFade className="lg:col-span-5">
              <p className="inline-flex items-center gap-2 rounded-badge bg-accent-soft px-2.5 py-1 text-xs font-semibold text-accent-soft-fg">
                <span className="size-1.5 rounded-full bg-accent" aria-hidden />
                Trợ lý dòng tiền cho RM doanh nghiệp SME
              </p>
              <h1 id="hero-title" className="mt-4 text-4xl font-display text-fg lg:text-5xl">
                Thấy khoảng hụt tiền trước khi kịp trễ hạn.
              </h1>
              <p className="mt-4 max-w-lg text-base text-fg-muted">
                CapMate quét 1.350 hồ sơ mỗi sáng, đo khoảng cần bù từ dự báo 26 tuần rồi xếp hạng các phương án tài trợ. RM chỉnh và ký trước khi khách hàng nhận.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Button asChild size="lg">
                  <Link to="/login">Dùng thử demo</Link>
                </Button>
                <Button asChild size="lg" variant="outline">
                  <a href="#cach-hoat-dong">Xem cách hoạt động</a>
                </Button>
              </div>
              <p className="mt-5 flex items-start gap-2 text-sm text-fg-muted">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-accent" aria-hidden />
                Chỉ là tư vấn - RM duyệt trước khi khách hàng nhận
              </p>
            </BlurFade>
            <BlurFade delay={0.08} className="lg:col-span-7">
              <div id="xem-thu" className="scroll-mt-20">
                <HeroPreview />
              </div>
            </BlurFade>
          </div>
        </section>

        <section id="tinh-nang" className="mx-auto max-w-7xl scroll-mt-16 px-4 py-16 sm:px-6 lg:py-20">
          <SectionHead eyebrow="Tính năng" title="Mỗi con số có nguồn, mỗi khuyến nghị có người ký." text="Các khối dưới đây chạy trên dữ liệu demo thật của CapMate. Bấm thử, bật tắt thử." />
          <div className="mt-10">
            <Bento />
          </div>
        </section>

        <section id="cach-hoat-dong" className="scroll-mt-16 border-y border-border bg-panel">
          <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:py-20">
            <SectionHead eyebrow="Cách hoạt động" title="Từ cảnh báo đến khuyến nghị trong ba bước." />
            <Workflow />
          </div>
        </section>

        <section id="an-toan" className="mx-auto max-w-7xl scroll-mt-16 px-4 py-16 sm:px-6 lg:py-20">
          <SectionHead eyebrow="An toàn" title="Kết quả đã kiểm lại, dữ liệu có rào chắn." text="Bộ tính toán được đối chiếu với kết quả độc lập trên dữ liệu ngày 03/12/2026." />
          <MetricsAndSafety />
        </section>

        <section className="mx-auto max-w-7xl px-4 pb-16 sm:px-6 lg:pb-20">
          <CtaBand />
        </section>
      </main>
      <LandingFooter />
    </>
  )
}
