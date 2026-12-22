import { ArrowRight } from "lucide-react";
import { useState } from "react";
import { useAtlas } from "../atlas/context";
import { go } from "../lib/router";
import { store } from "../store/store";
import { Logo } from "../ui/Logo";

const LEVELS = [
  ["A2", "Cơ bản", "Từ vựng giao tiếp hằng ngày"],
  ["B1", "Trung cấp", "Mục tiêu giao tiếp & IELTS 5.5–6.0"],
  ["B2", "Trung cao", "Mục tiêu nói tự tin & IELTS 6.5–7.0"],
  ["C1", "Nâng cao", "Diễn đạt học thuật & IELTS 7.5+"],
] as const;

const WORD_GOALS = [5, 10, 15, 20] as const;
const MINUTE_GOALS = [15, 30, 45, 60] as const;

export function Onboarding() {
  const atlas = useAtlas();
  const [level, setLevel] = useState(1);
  const [goalMode, setGoalMode] = useState<"words" | "time">("words");
  const [wordGoal, setWordGoal] = useState(10);
  const [minuteGoal, setMinuteGoal] = useState(30);

  const finish = () =>
    store.settings({
      onboarded: true,
      startLevel: Math.max(0, atlas.cefr.indexOf(LEVELS[level][0])),
      goalMode,
      dailyNew: wordGoal,
      dailyMinutes: minuteGoal,
    });

  return (
    <div className="onboard" role="dialog" aria-modal="true" aria-label="Thiết lập lộ trình học">
      <div className="onboard-card">
        <div className="onboard-top">
          <Logo markSize={58} />
        </div>
        <div className="onboard-body">
          <div>
            <h1 className="display">Mỗi từ một ngữ cảnh, ghép câu bật phản xạ</h1>
            <p className="lede">
              Luyện {atlas.count.toLocaleString()} từ vựng theo lịch FSRS kết hợp đặt câu theo 17 khung ngữ pháp tiếng Anh.
            </p>
          </div>
          <fieldset>
            <legend>Trình độ xuất phát</legend>
            <div className="choice-grid">
              {LEVELS.map(([code, name, desc], i) => (
                <button key={code} type="button" className={`choice ${level === i ? "is-on" : ""}`} onClick={() => setLevel(i)} aria-pressed={level === i}>
                  <span className={`chip chip-level lv-${code}`}>{code}</span>
                  <b>{name}</b>
                  <small>{desc}</small>
                </button>
              ))}
            </div>
          </fieldset>
          <fieldset>
            <legend>Cách tính mục tiêu hằng ngày</legend>
            <div className="segmented segmented-wide">
              <button type="button" className={goalMode === "words" ? "is-on" : ""} onClick={() => setGoalMode("words")} aria-pressed={goalMode === "words"}>
                Theo số từ
              </button>
              <button type="button" className={goalMode === "time" ? "is-on" : ""} onClick={() => setGoalMode("time")} aria-pressed={goalMode === "time"}>
                Theo thời gian
              </button>
            </div>
          </fieldset>
          <fieldset>
            <legend>{goalMode === "words" ? "Số từ mới mỗi ngày" : "Thời lượng luyện mỗi ngày"}</legend>
            {goalMode === "words" ? (
              <div className="segmented segmented-wide">
                {WORD_GOALS.map((n) => (
                  <button key={n} type="button" className={wordGoal === n ? "is-on" : ""} onClick={() => setWordGoal(n)} aria-pressed={wordGoal === n}>
                    {n} từ{n === 10 ? " · Đề xuất" : ""}
                  </button>
                ))}
              </div>
            ) : (
              <div className="segmented segmented-wide">
                {MINUTE_GOALS.map((m) => (
                  <button key={m} type="button" className={minuteGoal === m ? "is-on" : ""} onClick={() => setMinuteGoal(m)} aria-pressed={minuteGoal === m}>
                    {m} phút{m === 30 ? " · Đề xuất" : ""}
                  </button>
                ))}
              </div>
            )}
          </fieldset>
          <button type="button" className="btn btn-primary btn-xl" onClick={finish}>
            Bắt đầu học ngay <ArrowRight size={20} />
          </button>
          <button type="button" className="btn btn-ghost" onClick={() => go({ page: "me" })}>
            Đã có dữ liệu? Nhập hoặc đồng bộ ngay
          </button>
          <p className="muted">Không cần tài khoản. Tiến độ lưu cục bộ trên trình duyệt này và có thể đổi bất kỳ lúc nào trong mục Cài đặt &amp; Đồng bộ ngay dưới trang Tiến độ.</p>
        </div>
      </div>
    </div>
  );
}
