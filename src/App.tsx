import { BookOpen, ChevronLeft, ChevronRight, Compass, GraduationCap, Moon, RefreshCw, Search, Sun, Swords, User } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { AtlasContext, useAtlas, useEntry } from "./atlas/context";
import { loadOpenAtlas, loadPrivateAtlas } from "./atlas/data";
import type { Atlas } from "./atlas/types";
import { REPO_URL } from "./config";
import { closeWord, currentLocation, go, useLocation, type Route } from "./lib/router";
import { applyAppUpdate, checkForAppUpdate, type AppVersionInfo } from "./lib/updater";
import { AtlasPage } from "./pages/Atlas";
import { About } from "./pages/About";
import { Arena } from "./pages/Arena";
import { Learn } from "./pages/Learn";
import { Me } from "./pages/Me";
import { Onboarding } from "./pages/Onboarding";
import { Practice } from "./pages/Practice";
import { Today } from "./pages/Today";
import { cue } from "./lib/sound";
import { useMountEffect } from "./lib/useMountEffect";
import { initLinkedFileStatus, initLocalHostSync, useSyncStatus } from "./store/localSync";
import { buildDailyProgressSummary } from "./store/progressSync";
import { flush, store, useStore } from "./store/store";
import { EntryView } from "./ui/EntryView";
import { AmbienceController, AmbiencePicker } from "./ui/Ambience";
import { Logo } from "./ui/Logo";
import { Palette } from "./ui/Palette";
import { Sheet } from "./ui/Sheet";
import { Toasts } from "./ui/Toast";

const NAV: { page: Route["page"]; label: string; icon: typeof Compass }[] = [
  { page: "today", label: "Hôm nay & Luyện câu", icon: Compass },
  { page: "atlas", label: "Từ điển", icon: BookOpen },
  { page: "arena", label: "Đấu trường", icon: Swords },
];

function isNavActive(tabPage: Route["page"], currentPage: Route["page"]): boolean {
  if (tabPage === "today") return currentPage === "today" || currentPage === "practice";
  return currentPage === tabPage;
}

function useTheme() {
  const theme = useStore((s) => s.settings.theme);
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "system") root.removeAttribute("data-theme");
    else root.setAttribute("data-theme", theme);
    const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0E1115" : "#F4F0E7");
  }, [theme]);
  return theme;
}

export default function App() {
  const [open, setOpen] = useState<Atlas | null>(null);
  const [priv, setPriv] = useState<Atlas | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dataset = useStore((s) => s.settings.dataset);
  const atlas = dataset === "private" && priv ? priv : open;
  const syncedDataset = useRef<string | null>(null);
  useTheme();

  useMountEffect(() => {
    let live = true;
    loadOpenAtlas().then(
      (a) => {
        if (!live) return;
        syncedDataset.current = a.id;
        store.useDataset(a.id);
        setOpen(a);
        if (import.meta.env.DEV) loadPrivateAtlas(a).then((p) => live && setPriv(p), () => null);
      },
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  });

  useEffect(() => {
    if (atlas && syncedDataset.current !== atlas.id) {
      syncedDataset.current = atlas.id;
      store.useDataset(atlas.id);
    }
  }, [atlas]);

  if (error)
    return (
      <div className="boot">
        <Logo />
        <p>{error}</p>
        <button className="btn btn-primary" onClick={() => location.reload()}>
          Tải lại
        </button>
      </div>
    );
  if (!atlas)
    return (
      <div className="boot" aria-busy="true">
        <Logo />
        <span className="spinner" />
      </div>
    );
  return (
    <AtlasContext.Provider value={atlas}>
      <Shell privateAvailable={!!priv} />
    </AtlasContext.Provider>
  );
}

function Shell({ privateAvailable }: { privateAvailable: boolean }) {
  const atlas = useAtlas();
  const { route, word } = useLocation();
  const onboarded = useStore((s) => s.settings.onboarded);
  const theme = useStore((s) => s.settings.theme);
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const syncStatus = useSyncStatus();
  const [palette, setPalette] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<AppVersionInfo | null>(null);
  const focus = route.page === "learn";
  const dailySummary = buildDailyProgressSummary(atlas, progress, settings);
  const dailySummaryJson = JSON.stringify(dailySummary);

  useMountEffect(() => {
    const stopLocalSync = initLocalHostSync(() => {
      const cur = store.get();
      return buildDailyProgressSummary(atlas, cur.progress, cur.settings);
    });
    void initLinkedFileStatus();
    const check = () => {
      void checkForAppUpdate().then((info) => {
        if (info) setUpdateInfo(info);
      });
    };
    const timer = window.setTimeout(check, 2500);
    const onVis = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      stopLocalSync();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVis);
    };
  });

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t.tagName === "INPUT" || t.tagName === "TEXTAREA";
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPalette((p) => !p);
      } else if (e.key === "/" && !typing && !focus) {
        e.preventDefault();
        setPalette(true);
      }
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [focus]);

  useEffect(() => {
    if (!currentLocation().word) window.scrollTo({ top: 0 });
  }, [route.page]);

  const dark = theme === "dark" || (theme === "system" && matchMedia("(prefers-color-scheme: dark)").matches);

  return (
    <div className={`app ${focus ? "is-focus" : ""}`}>
      {!focus && (
        <header className="topbar">
          <a className="topbar-logo" href="#/" aria-label="Trang chủ Tự học Tiếng Anh">
            <Logo />
          </a>
          <nav className="topnav" aria-label="Điều hướng chính">
            {NAV.map(({ page, label }) => {
              const active = isNavActive(page, route.page);
              return (
                <a key={page} href={page === "today" ? "#/" : `#/${page}`} className={active ? "is-on" : ""} aria-current={active ? "page" : undefined}>
                  {label}
                </a>
              );
            })}
          </nav>
          <div className="topbar-tools">
            <button className="search-pill" onClick={() => setPalette(true)} aria-label="Tìm kiếm từ vựng">
              <Search size={17} />
              <span>Tìm từ</span>
              <kbd>⌘K</kbd>
            </button>
            <AmbiencePicker />
            <button className="icon-btn" onClick={() => store.settings({ theme: dark ? "light" : "dark" })} aria-label={dark ? "Chuyển sang nền sáng" : "Chuyển sang nền tối"} title={dark ? "Nền sáng" : "Nền tối"}>
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <a className={`utility-link ${route.page === "me" ? "is-on" : ""}`} href="#/me" aria-label="Hồ sơ & Cài đặt" title="Hồ sơ & Cài đặt" aria-current={route.page === "me" ? "page" : undefined}>
              <User size={18} />
              <span className="utility-text">Hồ sơ</span>
            </a>
            <a className={`utility-link ${route.page === "about" ? "is-on" : ""}`} href="#/about" aria-label="Phương pháp Tự học (K1)" title="Phương pháp (K1)" aria-current={route.page === "about" ? "page" : undefined}>
              <GraduationCap size={18} />
              <span className="utility-text">Phương pháp</span>
            </a>
          </div>
        </header>
      )}

      <main className="main" id="main" data-word-atlas-today={dailySummaryJson}>
        {updateInfo && (
          <div className="update-banner" role="status">
            <span>
              Đã có bản cập nhật mới ({updateInfo.buildId.slice(0, 10)}). Cập nhật ngay vẫn giữ nguyên toàn bộ tiến độ.
            </span>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => applyAppUpdate(flush)}
            >
              <RefreshCw size={14} /> Cập nhật giữ dữ liệu
            </button>
          </div>
        )}
        {route.page === "today" && <Today />}
        {route.page === "atlas" && <AtlasPage route={route} />}
        {route.page === "learn" && <Learn />}
        {route.page === "practice" && <Practice initialFrame={route.frame ?? null} />}
        {route.page === "arena" && <Arena />}
        {route.page === "me" && <Me privateAvailable={privateAvailable} syncCode={route.syncCode} />}
        {route.page === "about" && <About />}
      </main>

      {!focus && (
        <footer className="footer">
          <Logo compact />
          <div className="footer-links">
            <span>Chạy cục bộ offline · Mã nguồn mở MIT &amp; CC BY 4.0</span>
            <a href="#/about">Phương pháp (K1)</a>
            <a href="#/me">Hồ sơ &amp; Cài đặt</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer">
              GitHub
            </a>
          </div>
        </footer>
      )}

      {!focus && (
        <nav className="tabbar" aria-label="Điều hướng chính">
          {NAV.map(({ page, label, icon: Icon }) => {
            const active = isNavActive(page, route.page);
            return (
              <a key={page} href={page === "today" ? "#/" : `#/${page}`} className={active ? "is-on" : ""} aria-current={active ? "page" : undefined}>
                <Icon size={20} strokeWidth={active ? 2.1 : 1.7} />
                <span>{label}</span>
              </a>
            );
          })}
        </nav>
      )}

      {word && <WordSheet id={word} />}
      {palette && <Palette onClose={() => setPalette(false)} />}
      {!onboarded && syncStatus.initialSyncDone && route.page !== "about" && route.page !== "me" && <Onboarding />}
      <Toasts />
      <AmbienceController />
    </div>
  );
}

function WordSheet({ id }: { id: string }) {
  const atlas = useAtlas();
  useMountEffect(() => {
    if (store.get().settings.sfx) void cue("page");
  });
  const { entry, error } = useEntry(id);
  const ref = atlas.byId.get(id);
  const neighbor = useCallback(
    (d: number) => {
      if (!ref) return;
      const n = atlas.words[ref.order + d];
      if (n) go(currentLocation().route, n.id, true);
    },
    [atlas, ref],
  );
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "ArrowLeft") neighbor(-1);
      if (e.key === "ArrowRight") neighbor(1);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [neighbor]);
  return (
    <Sheet onClose={closeWord} label={ref ? `Từ vựng ${ref.word}` : "Từ vựng"}>
      {entry ? (
        <EntryView key={entry.id} entry={entry} />
      ) : error ? (
        <p className="sheet-error">{error}</p>
      ) : (
        <span className="spinner" />
      )}
      {ref && (
        <nav className="sheet-nav" aria-label="Chuyển từ vựng">
          <button className="icon-btn" onClick={() => neighbor(-1)} disabled={ref.order === 0} aria-label="Từ trước">
            <ChevronLeft size={20} />
          </button>
          <span>
            {(ref.order + 1).toLocaleString()} / {atlas.count.toLocaleString()}
          </span>
          <button className="icon-btn" onClick={() => neighbor(1)} disabled={ref.order >= atlas.count - 1} aria-label="Từ tiếp theo">
            <ChevronRight size={20} />
          </button>
        </nav>
      )}
    </Sheet>
  );
}
