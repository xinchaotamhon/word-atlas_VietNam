import { Check, Copy, Download, FileCheck2, Link2, RefreshCw, RotateCcw, Smartphone, Unlink, Upload } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useAtlas } from "../atlas/context";
import { useMountEffect } from "../lib/useMountEffect";
import {
  isFileSyncSupported,
  linkSyncFile,
  receiveRelaySyncOnce,
  startRelaySyncSender,
  syncLinkedFileNow,
  unlinkSyncFile,
  useSyncStatus,
  type RelaySyncHandle,
} from "../store/localSync";
import {
  buildDailyProgressSummary,
  formatDailySummaryText,
  sanitizeSyncCode,
  streakOf,
} from "../store/progressSync";
import { isMastered } from "../store/srs";
import {
  dayKey,
  exportBackup,
  importBackup,
  mergeBackup,
  resetProgress,
  store,
  useStore,
  type Settings,
} from "../store/store";
import { toast } from "../ui/Toast";

function heatLevel(v: number): number {
  if (v === 0) return 0;
  if (v < 10) return 1;
  if (v < 25) return 2;
  if (v < 50) return 3;
  return 4;
}

function formatClock(ts: number | null): string {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

interface MeProps {
  privateAvailable: boolean;
  syncCode?: string;
  embedded?: boolean;
}

export function SettingsAndSync({ privateAvailable, syncCode, embedded = true }: MeProps) {
  const atlas = useAtlas();
  const progress = useStore((s) => s.progress);
  const settings = useStore((s) => s.settings);
  const saveError = useStore((s) => s.saveError);
  const syncStatus = useSyncStatus();

  const mergeFileRef = useRef<HTMLInputElement>(null);
  const replaceFileRef = useRef<HTMLInputElement>(null);
  const senderRef = useRef<RelaySyncHandle | null>(null);
  const receiverRef = useRef<{ cancel: () => void } | null>(null);

  const [nowMs] = useState(() => Date.now());
  const [prevSyncProp, setPrevSyncProp] = useState(syncCode);
  const [codeInput, setCodeInput] = useState(() => syncCode ?? "");
  const [senderCode, setSenderCode] = useState<string | null>(null);
  const [relayBusy, setRelayBusy] = useState<"idle" | "sending" | "receiving">("idle");
  const [relayMessage, setRelayMessage] = useState<string | null>(null);
  const [copiedSyncLink, setCopiedSyncLink] = useState(false);

  if (syncCode !== prevSyncProp) {
    setPrevSyncProp(syncCode);
    if (syncCode) setCodeInput(syncCode);
  }

  useMountEffect(() => () => {
    senderRef.current?.cancel();
    receiverRef.current?.cancel();
  });

  const stats = useMemo(() => {
    const cards = Object.values(progress.cards);
    const days = Object.values(progress.days);
    const r = days.reduce((n, d) => n + d.r, 0);
    const c = days.reduce((n, d) => n + d.c, 0);
    const t = days.reduce((n, d) => n + d.t, 0);
    const forecast = Array.from({ length: 7 }, (_, i) => {
      const end = new Date(nowMs);
      end.setHours(23, 59, 59, 999);
      end.setDate(end.getDate() + i);
      const start = new Date(end);
      start.setHours(0, 0, 0, 0);
      return cards.filter((x) => (i === 0 ? x.due <= end.getTime() : x.due >= start.getTime() && x.due <= end.getTime())).length;
    });
    return {
      learned: cards.length,
      mastered: cards.filter(isMastered).length,
      reviews: r,
      accuracy: r ? Math.round((c / r) * 100) : 0,
      minutes: Math.round(t / 60),
      forecast,
    };
  }, [progress, nowMs]);

  const dailySummary = useMemo(
    () => buildDailyProgressSummary(atlas, progress, settings, nowMs),
    [atlas, progress, settings, nowMs],
  );
  const summaryJson = JSON.stringify(dailySummary);
  const summaryText = formatDailySummaryText(dailySummary);
  const fileSyncSupported = isFileSyncSupported();

  const set = (patch: Partial<Settings>) => store.settings(patch);
  const download = () => {
    const blob = new Blob([exportBackup()], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `tu-hoc-ngoai-ngu-backup-${dayKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  const handleMergeRestore = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) return toast("Tệp quá lớn, không giống bản sao lưu học tập.", "warn");
    const r = mergeBackup(await f.text());
    if (!r.ok) {
      toast(r.error, "warn");
      return;
    }
    if (r.addedCards > 0 || r.addedAtlas > 0) {
      toast(`Đã gộp thêm ${r.addedCards} từ FSRS và ${r.addedAtlas} thẻ Từ điển (tổng ${r.cards} từ)`, "ok");
    } else if (r.changed) {
      toast(`Đã cập nhật và đồng bộ dữ liệu (${r.cards} từ)`, "ok");
    } else {
      toast("Dữ liệu hiện tại đã đầy đủ và mới nhất", "info");
    }
  };

  const handleReplaceRestore = async (f: File) => {
    if (f.size > 30 * 1024 * 1024) return toast("Tệp quá lớn, không giống bản sao lưu học tập.", "warn");
    const r = importBackup(await f.text());
    toast(r.ok ? `Đã khôi phục ghi đè cho ${r.cards} từ` : r.error, r.ok ? "ok" : "warn");
  };

  const handleLinkFile = async (mode: "open" | "create") => {
    const res = await linkSyncFile(mode);
    if (!res.ok) {
      if (res.error) toast(res.error, "warn");
      return;
    }
    toast(`Đã liên kết tệp tự động: ${res.fileName}`, "ok");
  };

  const handleSyncFileNow = async () => {
    const res = await syncLinkedFileNow();
    if (!res.ok) {
      toast(res.error || "Không đồng bộ được tệp.", "warn");
      return;
    }
    const added = (res.addedCards ?? 0) + (res.addedAtlas ?? 0);
    toast(added > 0 ? `Đã đồng bộ thêm ${added} mục từ tệp` : "Đã đồng bộ hai chiều với tệp cục bộ", "ok");
  };

  const handleStartSendRelay = () => {
    senderRef.current?.cancel();
    receiverRef.current?.cancel();
    setSenderCode(null);
    setRelayMessage(null);
    setRelayBusy("sending");
    const handle = startRelaySyncSender({
      onStatus(msg) {
        setRelayMessage(msg);
      },
      onComplete() {
        senderRef.current = null;
        setRelayBusy("idle");
        setSenderCode(null);
        setRelayMessage("Đã gửi và gộp xong sang thiết bị nhận.");
        toast("Đã gửi tiến độ sang thiết bị kia", "ok");
      },
      onError(err) {
        senderRef.current = null;
        setRelayBusy("idle");
        setSenderCode(null);
        setRelayMessage(err);
        toast(err, "warn");
      },
    });
    if (handle) {
      senderRef.current = handle;
      setSenderCode(handle.code);
    } else {
      setRelayBusy("idle");
    }
  };

  const handleReceiveRelay = () => {
    const cleanCode = sanitizeSyncCode(codeInput);
    if (cleanCode.length < 4) {
      toast("Hãy nhập mã đồng bộ từ thiết bị kia.", "warn");
      return;
    }
    senderRef.current?.cancel();
    receiverRef.current?.cancel();
    setSenderCode(null);
    setRelayBusy("receiving");
    const handle = receiveRelaySyncOnce({
      code: cleanCode,
      onStatus(msg) {
        setRelayMessage(msg);
      },
      onComplete(result) {
        receiverRef.current = null;
        setRelayBusy("idle");
        const msg = `Đã nhận và gộp xong (${result.cards} từ, thêm ${result.addedCards} từ FSRS & ${result.addedAtlas} thẻ Từ điển).`;
        setRelayMessage(msg);
        toast(msg, "ok");
      },
      onError(err) {
        receiverRef.current = null;
        setRelayBusy("idle");
        setRelayMessage(err);
        toast(err, "warn");
      },
    });
    if (handle) receiverRef.current = handle;
    else setRelayBusy("idle");
  };

  const cancelRelay = () => {
    senderRef.current?.cancel();
    receiverRef.current?.cancel();
    senderRef.current = null;
    receiverRef.current = null;
    setRelayBusy("idle");
    setSenderCode(null);
    setRelayMessage("Đã hủy phiên đồng bộ.");
  };

  const maxF = Math.max(1, ...stats.forecast);
  const syncInviteLink = senderCode
    ? `${window.location.origin}${window.location.pathname}#/me?sync=${senderCode}`
    : "";

  return (
    <div className={embedded ? "settings-sync-embedded" : "page me"}>
      {!embedded && (
        <header className="page-head">
          <h1 className="display">Cài đặt &amp; Đồng bộ</h1>
          <p className="lede">Theo dõi tiến độ FSRS, tùy chỉnh mục tiêu ngày và đồng bộ dữ liệu học tập an toàn.</p>
        </header>
      )}

      <section className="stat-strip">
        <div>
          <dt>Chuỗi liên tục</dt>
          <dd>
            {streakOf(progress.days, nowMs, progress.atlasMemory)}
            <small>ngày</small>
          </dd>
        </div>
        <div>
          <dt>Đã học</dt>
          <dd>{stats.learned.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Nhớ lâu dài</dt>
          <dd>{stats.mastered.toLocaleString()}</dd>
        </div>
        <div>
          <dt>Độ chính xác lần đầu</dt>
          <dd>
            {stats.accuracy}
            <small>%</small>
          </dd>
        </div>
        <div>
          <dt>Thời gian học</dt>
          <dd>
            {stats.minutes}
            <small>phút</small>
          </dd>
        </div>
      </section>

      <p
        className="daily-sync-strip"
        data-word-atlas-today={summaryJson}
        data-date={dailySummary.date}
        data-new-count={dailySummary.newCount}
        data-review-count={dailySummary.reviewCount}
        data-due-remaining={dailySummary.dueRemaining}
        data-streak={dailySummary.streak}
        data-total-learned={dailySummary.totalLearned}
        aria-label={summaryText}
      >
        {summaryText}
      </p>

      <div className="me-grid">
        <section className="panel">
          <h2 className="panel-title">20 tuần gần đây</h2>
          <Heatmap days={progress.days} endMs={nowMs} />
          <p className="muted">Mỗi ô là một ngày, màu càng đậm số lượt học và ôn càng nhiều. Nhớ lâu dài nghĩa là độ ổn định trí nhớ vượt 21 ngày.</p>
        </section>

        <section className="panel">
          <h2 className="panel-title">Lượng ôn tập 7 ngày tới</h2>
          <ol className="forecast">
            {stats.forecast.map((n, i) => (
              <li key={i}>
                <span style={{ height: `${(n / maxF) * 100}%` }} />
                <b>{n}</b>
                <small>{i === 0 ? "Hôm nay" : i === 1 ? "Ngày mai" : `+${i}`}</small>
              </li>
            ))}
          </ol>
        </section>

        <section className="panel settings">
          <h2 className="panel-title">Cài đặt học tập</h2>
          <Field label="Chế độ mục tiêu" hint="Chọn theo dõi tiến độ ngày theo số từ/lượt hoặc theo số phút học.">
            <div className="segmented">
              <button type="button" className={settings.goalMode === "words" ? "is-on" : ""} onClick={() => set({ goalMode: "words" })}>
                Số từ
              </button>
              <button type="button" className={settings.goalMode === "time" ? "is-on" : ""} onClick={() => set({ goalMode: "time" })}>
                Thời gian
              </button>
            </div>
          </Field>
          <Field label="Từ mới mỗi ngày" hint="Ôn tập không giới hạn, thuật toán FSRS sắp xếp thẻ sắp quên.">
            <div className="segmented">
              {[5, 10, 15, 20, 30].map((n) => (
                <button key={n} type="button" className={settings.dailyNew === n ? "is-on" : ""} onClick={() => set({ dailyNew: n })}>
                  {n}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Mục tiêu phút/ngày" hint="Tổng thời gian học FSRS và luyện đặt câu trong ngày.">
            <div className="segmented">
              {[15, 30, 45, 60].map((m) => (
                <button key={m} type="button" className={settings.dailyMinutes === m ? "is-on" : ""} onClick={() => set({ dailyMinutes: m })}>
                  {m}p
                </button>
              ))}
            </div>
          </Field>
          <Field label="Bắt đầu từ độ khó nào" hint="Bỏ qua các từ cấp thấp bạn đã quen thuộc.">
            <div className="segmented">
              {atlas.cefr.map((l, i) => (
                <button key={l} type="button" className={settings.startLevel === i ? "is-on" : ""} onClick={() => set({ startLevel: i })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Tỷ lệ ghi nhớ mục tiêu" hint="Càng cao thì ôn càng thường xuyên. 90% là mức cân bằng tốt.">
            <div className="segmented">
              {[0.85, 0.9, 0.95].map((n) => (
                <button key={n} type="button" className={settings.retention === n ? "is-on" : ""} onClick={() => set({ retention: n })}>
                  {Math.round(n * 100)}%
                </button>
              ))}
            </div>
          </Field>
          <Field label="Giọng phát âm">
            <div className="segmented">
              <button type="button" className={settings.accent === "uk" ? "is-on" : ""} onClick={() => set({ accent: "uk" })}>
                Anh (UK)
              </button>
              <button type="button" className={settings.accent === "us" ? "is-on" : ""} onClick={() => set({ accent: "us" })}>
                Mỹ (US)
              </button>
            </div>
          </Field>
          <Field label="Giao diện">
            <div className="segmented">
              {(
                [
                  ["system", "Theo hệ thống"],
                  ["light", "Sáng"],
                  ["dark", "Tối"],
                ] as const
              ).map(([k, l]) => (
                <button key={k} type="button" className={settings.theme === k ? "is-on" : ""} onClick={() => set({ theme: k })}>
                  {l}
                </button>
              ))}
            </div>
          </Field>
          <Toggle label="Tự động phát âm" on={settings.autoplay} set={(v) => set({ autoplay: v })} />
          <Toggle label="Âm thanh thao tác" on={settings.sfx} set={(v) => set({ sfx: v })} />
          <Toggle label="Kèm câu hỏi chính tả khi ôn tập" on={settings.spell} set={(v) => set({ spell: v })} />
          {privateAvailable && (
            <Field label="Kho từ điển" hint="Kho từ riêng chỉ khả dụng trên máy chủ phát triển cục bộ.">
              <div className="segmented">
                <button type="button" className={settings.dataset === "open" ? "is-on" : ""} onClick={() => set({ dataset: "open" })}>
                  Từ điển mở
                </button>
                <button type="button" className={settings.dataset === "private" ? "is-on" : ""} onClick={() => set({ dataset: "private" })}>
                  Bộ riêng 8000
                </button>
              </div>
            </Field>
          )}
        </section>

        <section className="panel">
          <h2 className="panel-title">Dữ liệu &amp; Đồng bộ</h2>
          <p className="muted">
            Mặc định mỗi trình duyệt và địa chỉ web (ví dụ bản trực tuyến khác với bản chạy trên máy) giữ một bộ nhớ riêng, không tài khoản. Nếu mở một trình duyệt mới, số liệu sẽ là 0 cho tới khi đồng bộ hoặc nhập tệp JSON.
          </p>

          {syncStatus.localAutoSync === "active" && (
            <p className="sync-status-line is-ok">
              <FileCheck2 size={16} aria-hidden="true" />
              <span>
                Tự động đồng bộ cục bộ đang bật (.local)
                {syncStatus.lastLocalSyncAt ? ` · Cập nhật lúc ${formatClock(syncStatus.lastLocalSyncAt)}` : ""}
              </span>
            </p>
          )}

          {syncStatus.localSyncError && (
            <p className="warn-text">{syncStatus.localSyncError}</p>
          )}

          {syncStatus.linkedFileName && (
            <p className={`sync-status-line ${syncStatus.linkedFilePermitted ? "is-ok" : "is-warn"}`}>
              <Link2 size={16} aria-hidden="true" />
              <span>
                Tệp liên kết: <b>{syncStatus.linkedFileName}</b>
                {syncStatus.linkedFilePermitted
                  ? syncStatus.lastFileSyncAt
                    ? ` · Đã lưu lúc ${formatClock(syncStatus.lastFileSyncAt)}`
                    : " · Đang tự động lưu"
                  : " · Bấm «Đồng bộ tệp ngay» để cấp quyền phiên này"}
              </span>
            </p>
          )}

          {syncStatus.linkedFileError && (
            <p className="warn-text">{syncStatus.linkedFileError}</p>
          )}

          {saveError && (
            <p className="warn-text">
              Trình duyệt từ chối lưu (có thể do chế độ ẩn danh hoặc đầy bộ nhớ). Vui lòng sớm xuất sao lưu.
            </p>
          )}

          <div className="data-actions">
            <button type="button" className="btn btn-ghost" onClick={download}>
              <Download size={18} /> Xuất sao lưu
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => mergeFileRef.current?.click()}>
              <Upload size={18} /> Nhập &amp; gộp sao lưu
            </button>
            <input
              ref={mergeFileRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => e.target.files?.[0] && void handleMergeRestore(e.target.files[0]).finally(() => (e.target.value = ""))}
            />

            {fileSyncSupported && !syncStatus.linkedFileName && (
              <>
                <button type="button" className="btn btn-ghost" onClick={() => void handleLinkFile("create")}>
                  <Link2 size={18} /> Liên kết tệp mới
                </button>
                <button type="button" className="btn btn-ghost" onClick={() => void handleLinkFile("open")}>
                  <FileCheck2 size={18} /> Chọn tệp đồng bộ
                </button>
              </>
            )}

            {fileSyncSupported && syncStatus.linkedFileName && (
              <>
                <button type="button" className="btn btn-primary" onClick={() => void handleSyncFileNow()}>
                  <RefreshCw size={18} /> Đồng bộ tệp ngay
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    void unlinkSyncFile();
                    toast("Đã hủy liên kết tệp tự động");
                  }}
                >
                  <Unlink size={18} /> Hủy liên kết
                </button>
              </>
            )}

            <button
              type="button"
              className="btn btn-ghost btn-danger"
              onClick={() => {
                if (confirm("Bạn có chắc chắn muốn xóa toàn bộ lịch sử học tập? Thao tác này không thể hoàn tác, bạn nên xuất bản sao lưu trước.")) {
                  resetProgress();
                  toast("Lịch sử học tập đã được xóa");
                }
              }}
            >
              <RotateCcw size={18} /> Xóa lịch sử
            </button>
          </div>

          <details className="sync-details" open={Boolean(syncCode)}>
            <summary>Đồng bộ nhanh 2 trình duyệt / thiết bị &amp; ghi đè tệp</summary>
            <div className="sync-details-body">
              <p className="muted">
                Chuyển trực tiếp tiến độ giữa điện thoại và máy tính hoặc giữa bản web với bản cục bộ bằng mã 1 chạm (đi qua relay thời gian thực, không lưu trên máy chủ, gộp không mất dữ liệu cũ).
              </p>
              <div className="sync-relay-actions">
                {relayBusy === "idle" ? (
                  <button type="button" className="btn btn-primary" onClick={handleStartSendRelay}>
                    <Smartphone size={18} /> Tạo mã gửi tiến độ
                  </button>
                ) : (
                  <button type="button" className="btn btn-ghost" onClick={cancelRelay}>
                    Hủy phiên đồng bộ
                  </button>
                )}
              </div>

              {senderCode && (
                <div className="sync-code-bar">
                  <span className="sync-code-pill" lang="en">{senderCode}</span>
                  <button
                    type="button"
                    className="btn btn-ghost"
                    onClick={() => {
                      void navigator.clipboard?.writeText(syncInviteLink);
                      setCopiedSyncLink(true);
                      setTimeout(() => setCopiedSyncLink(false), 1800);
                    }}
                  >
                    {copiedSyncLink ? <Check size={16} /> : <Copy size={16} />}
                    {copiedSyncLink ? "Đã chép link" : "Sao chép link mở nhanh"}
                  </button>
                </div>
              )}

              <div className="sync-receive-row">
                <label className="sync-field-label" htmlFor="me-sync-code">
                  Nhận tiến độ từ mã thiết bị kia
                </label>
                <div className="sync-receive-controls">
                  <input
                    id="me-sync-code"
                    aria-label="Nhập mã đồng bộ"
                    className="sync-code-input"
                    value={codeInput}
                    onChange={(e) => setCodeInput(sanitizeSyncCode(e.target.value))}
                    placeholder="VD: K7M4P9Q2"
                    spellCheck={false}
                    autoComplete="off"
                  />
                  <button
                    type="button"
                    className="btn btn-ghost"
                    disabled={relayBusy !== "idle"}
                    onClick={handleReceiveRelay}
                  >
                    Nhận &amp; gộp
                  </button>
                </div>
              </div>

              {relayMessage && (
                <p className="muted" role="status" aria-live="polite">
                  {relayMessage}
                </p>
              )}

              <div className="sync-replace-row">
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    if (confirm("Nhập ghi đè sẽ thay thế toàn bộ dữ liệu hiện tại bằng nội dung tệp JSON. Tiếp tục?")) {
                      replaceFileRef.current?.click();
                    }
                  }}
                >
                  <Upload size={16} /> Khôi phục ghi đè toàn bộ từ tệp JSON
                </button>
                <input
                  ref={replaceFileRef}
                  type="file"
                  accept="application/json,.json"
                  hidden
                  onChange={(e) => e.target.files?.[0] && void handleReplaceRestore(e.target.files[0]).finally(() => (e.target.value = ""))}
                />
              </div>
            </div>
          </details>
        </section>
      </div>
    </div>
  );
}

export function Me({ privateAvailable, syncCode }: Omit<MeProps, "embedded">) {
  return <SettingsAndSync privateAvailable={privateAvailable} syncCode={syncCode} embedded={false} />;
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </div>
      {children}
    </div>
  );
}

function Toggle({ label, on, set }: { label: string; on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="field toggle">
      <b>{label}</b>
      <input type="checkbox" role="switch" checked={on} onChange={(e) => set(e.target.checked)} />
      <span className="switch" aria-hidden="true" />
    </label>
  );
}

function Heatmap({ days, endMs }: { days: Record<string, { r: number; t?: number }>; endMs: number }) {
  const weeks = 20;
  const end = new Date(endMs);
  const start = new Date(endMs);
  start.setDate(end.getDate() - (weeks * 7 - 1) - end.getDay());
  const cells: { k: string; v: number; future: boolean }[] = [];
  const d = new Date(start);
  for (let i = 0; i < (weeks + 1) * 7; i++) {
    const k = dayKey(d);
    const stat = days[k];
    const score = Math.max(stat?.r ?? 0, Math.floor((stat?.t ?? 0) / 60));
    cells.push({ k, v: score, future: d > end });
    d.setDate(d.getDate() + 1);
  }
  return (
    <div className="heatmap" role="img" aria-label="Biểu đồ nhiệt học tập">
      {cells.map((c) => (
        <span key={c.k} className={`h${c.future ? "x" : heatLevel(c.v)}`} title={`${c.k} · ${c.v} điểm hoạt động`} />
      ))}
    </div>
  );
}
