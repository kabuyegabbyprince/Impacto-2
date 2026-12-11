import React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Home,
  LayoutDashboard,
  ArrowLeft,
  ShieldCheck,
  Compass,
  FileCheck2,
  Video,
  Newspaper,
  MessageSquare
} from "lucide-react";
import { Three404Scene } from "../components/Three404Scene";
import { Button } from "../components/ui";
import { APP_CONFIG } from "../config";

export const NotFoundPage: React.FC = () => {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-slate-100/80 to-slate-200 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 text-slate-900 dark:text-white flex flex-col justify-between selection:bg-emerald-500 selection:text-white">
      {/* Top Minimal Branded Navigation Bar */}
      <header className="w-full max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between border-b border-slate-200/70 dark:border-slate-800/70">
        <Link to="/" className="flex items-center gap-2.5 group">
          <div className="h-10 w-10 rounded-xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform p-1.5">
            <svg className="h-full w-full text-[#156c45] dark:text-emerald-400" viewBox="0 0 100 100" fill="none">
              <circle cx="50" cy="35" r="25" stroke="currentColor" strokeWidth="8" />
              <circle cx="35" cy="65" r="25" stroke="currentColor" strokeWidth="8" />
              <circle cx="65" cy="65" r="25" stroke="currentColor" strokeWidth="8" />
              <polygon points="53,48 47,48 50,42" fill="#F59E0B" />
            </svg>
          </div>
          <div className="flex flex-col">
            <span className="font-bold font-display text-base text-slate-900 dark:text-white leading-tight tracking-tight">
              {APP_CONFIG.appName ? (
                APP_CONFIG.appName
              ) : (
                <>
                  Impact<span className="text-[#156c45] dark:text-emerald-500 font-black">o</span>
                </>
              )}
            </span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400 font-mono">
              Cooperative Governance Cloud
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2.5">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-bold bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400">
            HTTP 404
          </span>
          <Link to="/">
            <Button variant="outline" size="sm" className="h-8 text-xs font-bold rounded-xl hidden sm:inline-flex gap-1.5">
              <Home className="h-3.5 w-3.5" />
              <span>{t("notfound.home", "Home")}</span>
            </Button>
          </Link>
        </div>
      </header>

      {/* Main 404 Content Viewport */}
      <main className="flex-1 w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 sm:py-10 flex flex-col items-center justify-center text-center">
        {/* Centered Brand Emblem above 3D Canvas */}
        <div className="flex items-center gap-2 mb-3">
          <svg className="h-6 w-6 text-[#156c45] dark:text-emerald-400" viewBox="0 0 100 100" fill="none">
            <circle cx="50" cy="35" r="25" stroke="currentColor" strokeWidth="8" />
            <circle cx="35" cy="65" r="25" stroke="currentColor" strokeWidth="8" />
            <circle cx="65" cy="65" r="25" stroke="currentColor" strokeWidth="8" />
            <polygon points="53,48 47,48 50,42" fill="#F59E0B" />
          </svg>
          <span className="text-sm font-display font-extrabold tracking-tight text-slate-800 dark:text-slate-100">
            Impact<span className="text-[#156c45] dark:text-emerald-500 font-black">o</span>
          </span>
        </div>

        {/* Interactive 3D Canvas Showcase */}
        <div className="w-full h-64 sm:h-80 max-w-xl mx-auto rounded-3xl bg-slate-900/95 border border-slate-300/60 dark:border-slate-800 shadow-2xl overflow-hidden mb-6 flex items-center justify-center relative">
          <Three404Scene />
        </div>

        {/* Text Details & Status */}
        <div className="space-y-3 max-w-xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[#156c45] dark:text-emerald-400 text-xs font-semibold">
            <Compass className="h-3.5 w-3.5" />
            <span>{t("notfound.badge", "Page or Route Not Found")}</span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-extrabold font-display text-slate-900 dark:text-white tracking-tight">
            {t("notfound.title", "Lost in the Cooperative Cloud")}
          </h1>

          <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-md mx-auto">
            {t(
              "notfound.description",
              "The requested address could not be located on this server. The page may have been moved, renamed, or you might have followed an outdated link."
            )}
          </p>

          {/* Requested Path Callout */}
          <div className="pt-1">
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 bg-slate-200/70 dark:bg-slate-800/70 px-3 py-1 rounded-lg border border-slate-300/60 dark:border-slate-700/60 break-all select-all">
              Path: {location.pathname}
            </span>
          </div>
        </div>

        {/* Action Button Navigation Group */}
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 w-full max-w-md">
          <Link to="/" className="flex-1 min-w-[160px]">
            <Button className="w-full bg-[#156c45] hover:bg-[#115737] text-white font-bold text-xs h-11 rounded-xl flex items-center justify-center gap-2 shadow-md">
              <Home className="h-4 w-4" />
              <span>{t("notfound.return_portal", "Back to Home (/)")}</span>
            </Button>
          </Link>

          <Link to="/dashboard" className="flex-1 min-w-[140px]">
            <Button variant="outline" className="w-full text-xs font-bold h-11 rounded-xl flex items-center justify-center gap-2 border-slate-300 dark:border-slate-700">
              <LayoutDashboard className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t("notfound.open_dashboard", "Workspace")}</span>
            </Button>
          </Link>

          <button
            type="button"
            onClick={() => navigate(-1)}
            className="w-full sm:w-auto px-4 py-2.5 rounded-xl border border-slate-300/80 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t("notfound.go_back", "Go Back")}</span>
          </button>
        </div>

        {/* Helpful Suggested Route Links */}
        <div className="mt-10 pt-6 border-t border-slate-200/60 dark:border-slate-800/60 w-full max-w-xl">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block mb-3 font-mono">
            {t("notfound.helpful_destinations", "Popular Destinations")}
          </span>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <Link
              to="/dashboard/news"
              className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500 transition flex items-center gap-2 text-slate-700 dark:text-slate-200"
            >
              <Newspaper className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="truncate">News Feed</span>
            </Link>
            <Link
              to="/dashboard/chat"
              className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500 transition flex items-center gap-2 text-slate-700 dark:text-slate-200"
            >
              <MessageSquare className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="truncate">Chat Channels</span>
            </Link>
            <Link
              to="/verify"
              className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500 transition flex items-center gap-2 text-slate-700 dark:text-slate-200"
            >
              <FileCheck2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="truncate">Verification</span>
            </Link>
            <Link
              to="/meet"
              className="p-2.5 rounded-xl bg-white/80 dark:bg-slate-900/70 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500 transition flex items-center gap-2 text-slate-700 dark:text-slate-200"
            >
              <Video className="h-4 w-4 text-emerald-600 shrink-0" />
              <span className="truncate">Live Meet</span>
            </Link>
          </div>
        </div>
      </main>

      {/* Footer assuring data security */}
      <footer className="w-full py-4 px-6 border-t border-slate-200/60 dark:border-slate-800/60 text-center">
        <div className="flex items-center justify-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>
            {t(
              "notfound.security_notice",
              "All cooperative databases, member rosters, and cloud records remain 100% safe and unaffected."
            )}
          </span>
        </div>
      </footer>
    </div>
  );
};
