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
      {/* Cinematic 3D Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-400/20 bg-gradient-to-br from-slate-950 via-emerald-950 to-teal-950 px-6 py-12 text-white shadow-2xl sm:px-12 sm:py-16">
        {/* Lazy-loaded procedural Three.js city-grid backdrop */}
        <LazyCivicScene variant="hero" />

        {/* Readability contrast scrim above WebGL canvas */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-r from-slate-950/90 via-emerald-950/65 to-teal-950/25"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-slate-950/75 to-transparent"
        />

        {/* Crisp 2D Foreground Content */}
        <div className="relative z-10 grid items-end gap-8 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-300/30 bg-emerald-400/15 px-3.5 py-1 text-xs font-semibold text-emerald-100 backdrop-blur-md">
              <Sparkles className="h-3.5 w-3.5 text-teal-300" />
              {t('homeBadge')}
            </div>

            <h1 className="mt-5 text-3xl font-extrabold tracking-tight text-white drop-shadow-sm sm:text-5xl">
              {t('homeHeroTitle')}
            </h1>
            <p className="mt-4 max-w-2xl text-base leading-relaxed text-emerald-50/90 sm:text-lg">
              {t('homeHeroSubtitle')}
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                to="/submit"
                className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-slate-950 shadow-lg shadow-emerald-950/40 transition hover:bg-emerald-50"
              >
                <FilePlus2 className="h-4 w-4 text-emerald-700" />
                {t('homeCtaReport')}
                <ArrowRight className="h-4 w-4" />
              </Link>

              {user ? (
                <Link
                  to="/my-complaints"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/35 bg-emerald-500/20 px-5 py-3 text-sm font-semibold text-emerald-50 backdrop-blur-md transition hover:bg-emerald-500/30"
                >
                  <ClipboardList className="h-4 w-4" />
                  {t('homeCtaMyTickets')}
                </Link>
              ) : (
                <Link
                  to="/login"
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-300/35 bg-emerald-500/20 px-5 py-3 text-sm font-semibold text-emerald-50 backdrop-blur-md transition hover:bg-emerald-500/30"
                >
                  {t('homeCtaSignIn')}
                </Link>
              )}
            </div>
          </div>

          {/* Floating Frosted Glassmorphism Info Cards */}
          <div className="grid gap-3 sm:grid-cols-3 lg:col-span-4 lg:grid-cols-1">
            <div className="rounded-2xl border border-emerald-300/25 bg-slate-950/50 p-4 shadow-lg backdrop-blur-md">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-400/20 text-emerald-300">
                  <MapPin className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-extrabold text-teal-300">21</span>
              </div>
              <div className="mt-2 text-xs font-bold leading-snug text-white">
                {t('homeCard1Title')}
              </div>
            </div>

            <div className="rounded-2xl border border-teal-300/25 bg-slate-950/50 p-4 shadow-lg backdrop-blur-md">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-400/20 text-teal-300">
                  <Zap className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-extrabold text-emerald-300">A–H • 0–100</span>
              </div>
              <div className="mt-2 text-xs font-bold leading-snug text-white">
                {t('homeCard2Title')}
              </div>
            </div>

            <div className="rounded-2xl border border-emerald-300/25 bg-slate-950/50 p-4 shadow-lg backdrop-blur-md">
              <div className="flex items-center justify-between">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-400/20 text-emerald-300">
                  <ShieldCheck className="h-4 w-4" />
                </span>
                <span className="font-mono text-xs font-extrabold text-teal-300">1–5 ★</span>
              </div>
              <div className="mt-2 text-xs font-bold leading-snug text-white">
                {t('homeCard3Title')}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Highlights */}
      <section className="mt-10 grid gap-6 md:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-50 text-civic-600">
            <MapPin className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">{t('homeCard1Title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('homeCard1Body')}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-50 text-rose-600">
            <Zap className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">{t('homeCard2Title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('homeCard2Body')}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-900">{t('homeCard3Title')}</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">{t('homeCard3Body')}</p>
        </div>
      </section>
    </div>
  );
}
