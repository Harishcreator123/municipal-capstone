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
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

export function HomePage() {
  const { user } = useAuth();
  const { t } = useLanguage();

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-civic-900 via-civic-800 to-blue-900 px-6 py-12 text-white shadow-xl sm:px-12 sm:py-16">
        <div className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-sky-400/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-indigo-400/20 blur-3xl" />

        <div className="relative max-w-3xl">
          <div className="inline-flex items-center gap-2 rounded-full border border-sky-300/30 bg-sky-400/10 px-3.5 py-1 text-xs font-semibold text-sky-200">
            <Sparkles className="h-3.5 w-3.5" />
            {t('homeBadge')}
          </div>

          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-5xl">
            {t('homeHeroTitle')}
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-200 sm:text-lg">
            {t('homeHeroSubtitle')}
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Link
              to="/submit"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-bold text-civic-900 shadow-lg transition hover:bg-sky-50"
            >
              <FilePlus2 className="h-4 w-4 text-civic-600" />
              {t('homeCtaReport')}
              <ArrowRight className="h-4 w-4" />
            </Link>

            {user ? (
              <Link
                to="/my-complaints"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-300/30 bg-sky-500/20 px-5 py-3 text-sm font-semibold text-sky-100 transition hover:bg-sky-500/30"
              >
                <ClipboardList className="h-4 w-4" />
                {t('homeCtaMyTickets')}
              </Link>
            ) : (
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-sky-300/30 bg-sky-500/20 px-5 py-3 text-sm font-semibold text-sky-100 transition hover:bg-sky-500/30"
              >
                {t('homeCtaSignIn')}
              </Link>
            )}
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
