import { useMemo } from "react";
import { useAtlas } from "../atlas/context";
import { store } from "../store/store";
import { SpotlightTour, type AtlasTourStep } from "../ui/AtlasTour";

export function Onboarding() {
  const atlas = useAtlas();
  const steps = useMemo<readonly AtlasTourStep[]>(
    () => [
      {
        id: "welcome",
        selector: ".topbar-logo",
        title: "Chào mừng tới Tự học Ngoại ngữ",
        body: `Kho ${atlas.count.toLocaleString()} từ vựng, câu giao tiếp, ngữ cảnh IELTS, 17 mẫu ngữ pháp và động từ bất quy tắc V1–V2–V3 — chạy offline ngay trên trình duyệt, không cần tài khoản hay chọn trình độ trước.`,
      },
      {
        id: "nav-today",
        selector: '.topnav a[href="#/"], .tabbar a[href="#/"]',
        title: "Tab Tiến độ",
        body: "Theo dõi số lượt học hôm nay, chuỗi ngày, nhịp học 7 ngày, lời dạy của Bác Hồ và mục Cài đặt · Sao lưu & Đồng bộ nằm ngay bên dưới.",
      },
      {
        id: "nav-atlas",
        selector: '.topnav a[href="#/atlas"], .tabbar a[href="#/atlas"]',
        title: "Tab Học và làm",
        body: "Nơi luyện toàn bộ từ vựng, câu Hàng ngày, ngữ cảnh IELTS, 17 mẫu ngữ pháp và bảng động từ bất quy tắc V1–V2–V3. Vào tab này bấm nút «Hướng dẫn» để xem chi tiết từng vùng thẻ.",
      },
      {
        id: "today-goal",
        selector: ".almanac-tally-band",
        title: "Bắt đầu học & ôn hằng ngày",
        body: "Bấm «Bắt đầu học & ôn» để luyện theo lịch FSRS (mặc định 10 từ mới/ngày — đổi được trong Cài đặt), hoặc bấm «Mở Học và làm» để tự chọn từ, câu và ngữ pháp.",
      },
      {
        id: "atlas-modes",
        selector: '[data-tour="atlas-modes"]',
        title: "5 chế độ trong Học và làm",
        body: "Chuyển nhanh giữa Từ vựng, Câu Hàng ngày, Ngữ cảnh IELTS, 17 Mẫu Ngữ pháp và bảng Động từ bất quy tắc V1–V2–V3.",
      },
      {
        id: "atlas-card",
        selector: '[data-tour="atlas-grid"] .tile, [data-tour="atlas-grid"] .row',
        title: "Thẻ luyện phản xạ",
        body: "Bấm «Học» hoặc «Ôn tập» để nghe câu hằng ngày rồi đoán & gõ ẩn chữ → chọn Từ loại → Ngữ pháp ngẫu nhiên 17 dạng → V1–V2–V3 (có loa nghe câu & con mắt hé lộ 1 giây).",
      },
      {
        id: "search",
        selector: ".search-pill",
        title: "Tìm từ nhanh mọi lúc",
        body: "Bấm vào đây hoặc nhấn ⌘K / phím / ở bất kỳ màn hình nào để mở hộp tra cứu nhanh.",
      },
      {
        id: "tools",
        selector: ".topbar-tools",
        title: "Âm nền & Giao diện",
        body: "Chọn âm thanh nền tập trung (hoặc nhạc của bạn) và chuyển đổi nhanh giữa nền Sáng / Tối.",
      },
      {
        id: "sync",
        selector: ".almanac-settings-drawer",
        title: "Lưu offline & Đồng bộ",
        body: "Dữ liệu lưu cục bộ trên trình duyệt. Mở mục Cài đặt học tập · Sao lưu & Đồng bộ để đổi số từ/ngày, xuất tệp JSON hoặc đồng bộ sang thiết bị khác.",
      },
    ],
    [atlas.count],
  );

  const finish = () => store.settings({ onboarded: true });

  return (
    <SpotlightTour
      steps={steps}
      onClose={finish}
      finishLabel="Bắt đầu học"
      skipLabel="Bỏ qua"
      className="onboard-tour"
      ariaLabelledBy="onboard-tour-title"
      allowCenteredFallback
    />
  );
}
