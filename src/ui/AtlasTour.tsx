import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

export interface AtlasTourStep {
  id: string;
  selector: string;
  title: string;
  body: string;
}

const ALL_TOUR_STEPS: readonly AtlasTourStep[] = [
  {
    id: "modes",
    selector: '[data-tour="atlas-modes"]',
    title: "5 chế độ trong Học và làm",
    body: "Chuyển nhanh giữa Từ vựng, Câu Hàng ngày, Ngữ cảnh IELTS, 17 Mẫu Ngữ pháp và bảng Động từ bất quy tắc V1–V2–V3.",
  },
  {
    id: "filters",
    selector: '[data-tour="atlas-filters"]',
    title: "Bộ lọc thông minh",
    body: "Lọc theo độ khó A1–C2, chủ đề, từ loại và mẫu ngữ pháp. Trên máy tính rê chuột để xem chú thích; trên điện thoại mở mục 17 Mẫu Ngữ pháp hoặc chạm thẻ xem chi tiết.",
  },
  {
    id: "toolbar",
    selector: '[data-tour="atlas-toolbar"]',
    title: "Trạng thái & công cụ nhớ",
    body: "Lọc thẻ đến hạn ôn, ẩn thẻ đã xong, trộn ngẫu nhiên, ẩn/hiện chữ, che tranh (chạm mở 1 giây) hoặc đổi giữa lưới ảnh và danh sách.",
  },
  {
    id: "card",
    selector: '[data-tour="atlas-grid"] .tile, [data-tour="atlas-grid"] .row',
    title: "Nghe câu → Gõ từ → Quiz → V1–V2–V3",
    body: "Bấm «Học» (hoặc «Ôn tập» với thẻ đã học) để nghe câu hằng ngày và tự đoán gõ ẩn chữ; bấm loa để nghe câu không lộ chữ hoặc con mắt để xem 1 giây. Gõ đúng sẽ hiện Nghĩa + IPA (chạm IPA để nghe riêng từ), chọn Từ loại 1/3, Ngữ pháp 1/3, và gõ V1 → V2 → V3 với động từ bất quy tắc.",
  },
  {
    id: "memory",
    selector: '[data-tour="atlas-grid"] .tile, [data-tour="atlas-grid"] .row',
    title: "Hẹn lịch ôn & phạt lùi mốc",
    body: "Nút Đáp án tính 1 lần sai (sai quá 3 lần sẽ lùi mốc nhớ; bấm Esc để đóng). Chạm mở thẻ để chỉnh thanh tần suất 6 giờ – 30 ngày; mỗi thẻ hoàn thành tự cộng vào chuỗi ngày trên tab Tiến độ.",
  },
  {
    id: "search",
    selector: '[data-tour="atlas-search"]',
    title: "Tìm từ nhanh",
    body: "Gõ từ tiếng Anh ngay tại đây, hoặc bấm ⌘K / phím / ở bất kỳ màn hình nào để mở hộp tìm kiếm nhanh.",
  },
  {
    id: "sync",
    selector: '[data-tour="atlas-toolbar"]',
    title: "Lưu offline & đồng bộ",
    body: "Mọi tiến độ lưu trực tiếp trên trình duyệt, không cần tài khoản. Mở tab Tiến độ → Cài đặt học tập · Sao lưu & Đồng bộ để xuất tệp JSON hoặc chuyển dữ liệu sang thiết bị khác.",
  },
];

function findVisibleTarget(selector: string): HTMLElement | null {
  const parts = selector.split(",").map((s) => s.trim()).filter(Boolean);
  for (const part of parts) {
    const els = document.querySelectorAll<HTMLElement>(part);
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) return el;
    }
  }
  return null;
}

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function SpotlightTour({
  steps: rawSteps,
  onClose,
  finishLabel = "Xong",
  skipLabel = "Đóng",
  className = "",
  ariaLabelledBy = "atlas-tour-title",
  allowCenteredFallback = false,
}: {
  steps: readonly AtlasTourStep[];
  onClose: () => void;
  finishLabel?: string;
  skipLabel?: string;
  className?: string;
  ariaLabelledBy?: string;
  allowCenteredFallback?: boolean;
}) {
  const [steps, setSteps] = useState<readonly AtlasTourStep[] | null>(null);
  const [idx, setIdx] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [popPos, setPopPos] = useState<{ top: number; left: number; width: number }>({
    top: 84,
    left: 16,
    width: 340,
  });

  // Resolve matching DOM targets after commit so sibling headers/pages already exist on first load.
  useLayoutEffect(() => {
    const matched = rawSteps.filter((s) => Boolean(findVisibleTarget(s.selector)));
    if (matched.length > 0) {
      setSteps(matched);
    } else if (allowCenteredFallback && rawSteps.length > 0) {
      setSteps(rawSteps.slice(0, 1));
    } else {
      setSteps([]);
    }
    setIdx(0);
  }, [rawSteps, allowCenteredFallback]);

  const step = steps ? steps[idx] : undefined;

  const measure = useMemo(
    () => () => {
      if (!step) return;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const cardW = Math.min(356, vw - 24);
      const cardH = Math.ceil(cardRef.current?.getBoundingClientRect().height || 236);
      const el = findVisibleTarget(step.selector);
      if (!el) {
        setTargetRect(null);
        setPopPos({
          top: Math.max(12, Math.round(vh / 2 - cardH / 2)),
          left: Math.round((vw - cardW) / 2),
          width: cardW,
        });
        return;
      }
      const r = el.getBoundingClientRect();
      const pad = 6;
      const rect: RectBox = {
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(vw - 8, r.width + pad * 2),
        height: Math.min(vh - 8, r.height + pad * 2),
      };
      setTargetRect(rect);

      const spaceBelow = vh - (rect.top + rect.height);
      const spaceRight = vw - (rect.left + rect.width);
      const spaceLeft = rect.left;

      let top: number;
      let left: number;
      if (vw >= 760 && spaceRight >= cardW + 20 && rect.width < vw * 0.5) {
        left = rect.left + rect.width + 14;
        top = Math.max(12, Math.min(vh - cardH - 12, rect.top));
      } else if (vw >= 760 && spaceLeft >= cardW + 20 && rect.width < vw * 0.5) {
        left = rect.left - cardW - 14;
        top = Math.max(12, Math.min(vh - cardH - 12, rect.top));
      } else {
        top =
          spaceBelow >= cardH + 16
            ? Math.min(vh - cardH - 12, rect.top + rect.height + 12)
            : rect.top >= cardH + 16
              ? Math.max(12, rect.top - cardH - 12)
              : Math.max(12, Math.min(vh - cardH - 12, vh / 2 - cardH / 2));
        left =
          vw < 560
            ? Math.round((vw - cardW) / 2)
            : Math.max(12, Math.min(vw - cardW - 12, rect.left));
      }
      setPopPos({ top, left, width: cardW });
    },
    [step],
  );

  useLayoutEffect(() => {
    if (steps === null) return;
    if (!step) {
      onClose();
      return;
    }
    const el = findVisibleTarget(step.selector);
    if (el) {
      const r = el.getBoundingClientRect();
      if (r.top < 72 || r.bottom > window.innerHeight - 24) {
        el.scrollIntoView({ behavior: "auto", block: "center" });
      }
    }
    measure();
    const raf = requestAnimationFrame(measure);
    return () => cancelAnimationFrame(raf);
  }, [step, measure, onClose]);

  useEffect(() => {
    if (!steps || steps.length === 0) return;
    const onResize = () => measure();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowRight" || e.key === "Enter") {
        e.preventDefault();
        if (idx >= steps.length - 1) onClose();
        else setIdx((i) => i + 1);
      } else if (e.key === "ArrowLeft" && idx > 0) {
        e.preventDefault();
        setIdx((i) => i - 1);
      }
    };
    window.addEventListener("resize", onResize);
    window.addEventListener("scroll", onResize, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("resize", onResize);
      window.removeEventListener("scroll", onResize);
      window.removeEventListener("keydown", onKey);
    };
  }, [measure, onClose, idx, steps]);

  if (!steps || !step) return null;

  return (
    <div
      className={`tour-layer ${className}`.trim()}
      role="dialog"
      aria-modal="true"
      aria-labelledby={ariaLabelledBy}
    >
      <div className="tour-backdrop" onClick={onClose} aria-hidden="true" />
      {targetRect && (
        <div
          className="tour-spotlight"
          style={{
            top: targetRect.top,
            left: targetRect.left,
            width: targetRect.width,
            height: targetRect.height,
          }}
          aria-hidden="true"
        />
      )}
      {!targetRect && <div className="tour-dim" aria-hidden="true" />}
      <div
        ref={cardRef}
        className="tour-card"
        style={{ top: popPos.top, left: popPos.left, width: popPos.width }}
      >
        <div className="tour-card-head">
          <span className="tour-step-count">
            Bước {idx + 1}/{steps.length}
          </span>
          <button
            type="button"
            className="icon-btn tour-close"
            onClick={onClose}
            aria-label="Đóng hướng dẫn"
            title="Đóng hướng dẫn (Esc)"
          >
            <X size={16} />
          </button>
        </div>
        <h2 id={ariaLabelledBy} className="tour-title">
          {step.title}
        </h2>
        <p className="tour-body">{step.body}</p>
        <div className="tour-actions">
          <button type="button" className="btn btn-ghost tour-skip" onClick={onClose}>
            {skipLabel}
          </button>
          <div className="tour-nav">
            <button
              type="button"
              className="btn btn-ghost"
              disabled={idx === 0}
              onClick={() => setIdx((i) => Math.max(0, i - 1))}
            >
              <ChevronLeft size={16} /> Trước
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => (idx >= steps.length - 1 ? onClose() : setIdx((i) => i + 1))}
            >
              {idx >= steps.length - 1 ? finishLabel : (
                <>
                  Tiếp <ChevronRight size={16} />
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AtlasTour({ onClose }: { onClose: () => void }) {
  return <SpotlightTour steps={ALL_TOUR_STEPS} onClose={onClose} />;
}
