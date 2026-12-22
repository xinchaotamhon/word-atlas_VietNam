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
    title: "Chế độ học",
    body: "Chuyển nhanh giữa Từ vựng, Câu Hàng ngày, Ngữ cảnh IELTS, 17 Mẫu Ngữ pháp và bảng Động từ bất quy tắc V1–V2–V3.",
  },
  {
    id: "filters",
    selector: '[data-tour="atlas-filters"]',
    title: "Bộ lọc thông minh",
    body: "Lọc theo độ khó A1–C2, chủ đề, từ loại và mẫu ngữ pháp. Rê chuột vào từng nút từ loại hoặc ngữ pháp để xem chú thích và ví dụ.",
  },
  {
    id: "toolbar",
    selector: '[data-tour="atlas-toolbar"]',
    title: "Trạng thái & công cụ",
    body: "Lọc nhanh thẻ đến hạn ôn, ẩn bớt thẻ đã xong, trộn ngẫu nhiên, ẩn chữ, che tranh hoặc đổi giữa dạng lưới và danh sách.",
  },
  {
    id: "card",
    selector: '[data-tour="atlas-grid"] .tile, [data-tour="atlas-grid"] .row',
    title: "Thẻ luyện gõ & mốc nhớ",
    body: "Bấm biểu tượng bàn phím để gõ ẩn chữ (hiện nghĩa, IPA, chọn từ loại 3 lựa chọn, câu ngữ pháp ngẫu nhiên 3 lựa chọn và V2/V3 nếu là bất quy tắc). Hoàn thành thẻ sẽ tự động cộng vào chuỗi ngày học và hẹn lịch ôn 6 giờ – 30 ngày.",
  },
  {
    id: "search",
    selector: '[data-tour="atlas-search"]',
    title: "Tìm từ nhanh",
    body: "Gõ từ khóa tiếng Anh ngay tại đây, hoặc bấm ⌘K / phím / ở bất kỳ màn hình nào để mở hộp tìm kiếm nhanh.",
  },
];

interface RectBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export function AtlasTour({ onClose }: { onClose: () => void }) {
  const steps = useMemo(
    () => ALL_TOUR_STEPS.filter((s) => Boolean(document.querySelector(s.selector))),
    [],
  );
  const [idx, setIdx] = useState(0);
  const cardRef = useRef<HTMLDivElement>(null);
  const [targetRect, setTargetRect] = useState<RectBox | null>(null);
  const [popPos, setPopPos] = useState<{ top: number; left: number; width: number }>({
    top: 84,
    left: 16,
    width: 340,
  });

  const step = steps[idx];

  const measure = useMemo(
    () => () => {
      if (!step) return;
      const el = document.querySelector<HTMLElement>(step.selector);
      if (!el) {
        setTargetRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      const pad = 6;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rect: RectBox = {
        top: Math.max(4, r.top - pad),
        left: Math.max(4, r.left - pad),
        width: Math.min(vw - 8, r.width + pad * 2),
        height: Math.min(vh - 8, r.height + pad * 2),
      };
      setTargetRect(rect);

      const cardW = Math.min(348, vw - 24);
      const cardH = Math.ceil(cardRef.current?.getBoundingClientRect().height || 236);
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
    if (!step) {
      onClose();
      return;
    }
    const el = document.querySelector<HTMLElement>(step.selector);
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
  }, [measure, onClose, idx, steps.length]);

  if (!step) return null;

  return (
    <div className="tour-layer" role="dialog" aria-modal="true" aria-labelledby="atlas-tour-title">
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
        <h2 id="atlas-tour-title" className="tour-title">
          {step.title}
        </h2>
        <p className="tour-body">{step.body}</p>
        <div className="tour-actions">
          <button type="button" className="btn btn-ghost tour-skip" onClick={onClose}>
            Đóng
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
              {idx >= steps.length - 1 ? "Xong" : (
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
