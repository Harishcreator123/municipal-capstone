import { Link } from 'react-router-dom';
import {
  ArrowRight,
  ClipboardList,
  FilePlus2,
  MapPin,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';
import { LazyCivicScene } from '../components/vfx/WebGLErrorBoundary';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export function HomePage() {
  const { user } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Cinematic Calm Ocean-Teal 3D Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-teal-200/20 bg-gradient-to-br from-[#0A1A22] via-[#0E222B] to-[#12333C] px-6 py-12 text-white shadow-xl sm:px-12 sm:py-16">
        {/* Lazy-loaded procedural Three.js city-grid backdrop */}
        <LazyCivicScene variant="hero" />

        {/* Subtle cohesive soft shimmer wash + gentle cyan-sage mist readability scrim */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden select-none"
        >
          <div className="calm-hero-wash absolute -inset-y-10 left-0 w-52" />
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0A1A22]/88 via-[#0E222B]/62 to-[#12333C]/28"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#0A1A22]/75 to-transparent"
        />

        {/* Crisp 2D Foreground Content */}
        <div className="relative z-10 grid items-end gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1 text-xs font-semibold text-teal-100 backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-teal-200" />
              {t('homeBadge')}
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white drop-shadow-sm sm:text-5xl">
              {t('homeHeroTitle')}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-teal-50/90 sm:text-lg">
              {t('homeHeroSubtitle')}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/submit"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#0E222B] shadow-lg transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#ECF6F6]"
              >
                <FilePlus2 className="h-4 w-4 text-[#0F766E]" />
                {t('homeCtaReport')}
                <ArrowRight className="h-4 w-4" />
              </Link>

              {user ? (
                <Link
                  to="/my-complaints"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20"
                >
                  <ClipboardList className="h-4 w-4" />
                  {t('homeCtaMyTickets')}
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-semibold text-white backdrop-blur-md transition-all duration-200 hover:-translate-y-0.5 hover:bg-white/20"
                >
                  {t('homeCtaSignIn')}
                </Link>
              )}
            </div>
          </div>

          {/* Floating Frosted Glassmorphism Info Cards */}
          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
            <div className="rounded-2xl border border-white/15 bg-white/10 p-4 shadow-lg backdrop-blur-md transition-all duration-200 hover:bg-white/15">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#5B97B8]/25 text-sky-200">
                  <MapPin className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-extrabold tabular-nums text-sky-200">
                  21
                </span>
              </div>
              <div className="mt-2 text-xs font-bold leading-snug text-white">
                {t('homeCard1Title')}
              </div>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/10 p-4 shadow-lg backdrop-blur-md transition-all duration-200 hover:bg-white/15">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#D4AA61]/25 text-amber-200">
                  <Zap className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-extrabold tabular-nums text-teal-200">
                  A–H • 0–100
                </span>
              </div>
              <div className="mt-2 text-xs font-bold leading-snug text-white">
                {t('homeCard2Title')}
              </div>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/10 p-4 shadow-lg backdrop-blur-md transition-all duration-200 hover:bg-white/15">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-[#74A88B]/25 text-emerald-200">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-extrabold tabular-nums text-emerald-200">
                  1–5 ★
                </span>
              </div>
              <div className="mt-2 text-xs font-bold leading-snug text-white">
                {t('homeCard3Title')}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Highlights — Calm Multi-Color Soft Pastel Halos */}
      <section className="mt-10 grid gap-6 md:grid-cols-3">
        <div className="calm-card p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#C8DFEE] bg-[#EBF4FA] text-[#1D4E89]">
            <MapPin className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#0E222B]">{t('homeCard1Title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('homeCard1Body')}</p>
        </div>

        <div className="calm-card p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#EAD6AE] bg-[#FBF5E8] text-[#8A5A12]">
            <Zap className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#0E222B]">{t('homeCard2Title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('homeCard2Body')}</p>
        </div>

        <div className="calm-card p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-calm-hover">
          <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#C6E0D1] bg-[#EDF6F1] text-[#2D6A4F]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-[#0E222B]">{t('homeCard3Title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('homeCard3Body')}</p>
        </div>
      </section>
    </div>
  );
}
