import { ArrowUpRight, Database, Github } from "lucide-react";
import { useAtlas } from "../atlas/context";
import { REPO_URL, UPSTREAM_AUTHOR, UPSTREAM_URL } from "../config";
import { Mark } from "../ui/Logo";

export function About() {
  const atlas = useAtlas();
  return (
    <div className="page about">
      <header className="about-hero">
        <div className="about-mark-box">
          <Mark size={64} />
        </div>
        <div>
          <h1 className="display">Phương pháp Tự học Tiếng Anh (K1 → K2)</h1>
          <p className="lede">
            Biết từ vựng nhưng vẫn ngập ngừng khi nói xảy ra khi người học mới dừng ở nhận diện mặt chữ và ghép từng từ rời rạc. Ứng dụng kết hợp kho {atlas.count.toLocaleString()} mục từ Word Atlas với bài tập dựng câu theo khung ngữ pháp và hồi tưởng chủ động để chuyển kiến thức từ điển (K1) thành phản xạ giao tiếp và IELTS (K2).
          </p>
          <p className="lede">
            Học từ, tra từ điển, ôn FSRS và chấm phát âm Whisper chạy 100% cục bộ trên trình duyệt (offline-first, không cần đăng ký, không khóa API bên ngoài). Chỉ khi bạn chủ động vào <b>Đấu trường</b> trực tuyến, tạo mã đồng bộ hai thiết bị nhất thời (qua relay không lưu dữ liệu), hoặc dán đường dẫn nhạc nền ngoài máy mới có kết nối mạng. Mã nguồn mở theo giấy phép MIT và dữ liệu theo CC BY 4.0, kế thừa kho từ điển và tranh minh họa từ dự án <b>word-atlas</b> của{" "}
            <a className="link" href={UPSTREAM_URL} target="_blank" rel="noreferrer">
              @{UPSTREAM_AUTHOR} <ArrowUpRight size={13} />
            </a>
            .
          </p>
          <div className="about-actions">
            <a className="btn btn-primary" href={REPO_URL} target="_blank" rel="noreferrer">
              <Github size={18} /> Xem mã nguồn trên GitHub
            </a>
            <a className="btn btn-ghost" href={`${REPO_URL}/tree/main/data`} target="_blank" rel="noreferrer">
              <Database size={18} /> Dữ liệu JSON / CSV
            </a>
          </div>
        </div>
      </header>

      <div className="about-grid">
        <section className="panel">
          <h2 className="panel-title">Nguyên lý cốt lõi (K1 → K2)</h2>
          <ul className="feature-list">
            <li>
              <b>Đặt khung cấu trúc trước khi ghép từ.</b> Mỗi lượt luyện chọn ngẫu nhiên hoặc chỉ định 1 trong 17 khung câu (ví dụ Đề nghị Modal, Nguyên nhân – Kết quả, Câu điều kiện) để bộ não phản xạ theo cả khung ngữ pháp thay vì dịch từng từ.
            </li>
            <li>
              <b>Xem từ mới · Tự nhớ từ cũ.</b> Từ chưa học được phép mở xem nghĩa, IPA, âm thanh và cụm từ đi kèm (collocations). Từ đã học qua FSRS bị ẩn mặt chữ hoàn toàn để ép truy hồi từ trí nhớ dài hạn trước khi kiểm tra.
            </li>
            <li>
              <b>Ôn FSRS đúng lúc sắp quên.</b> Thuật toán FSRS lên lịch ôn theo độ ổn định trí nhớ của từng thẻ và chỉ tính điểm ở lần thử đầu tiên.
            </li>
            <li>
              <b>Nghe phát âm cặp âm tối thiểu cục bộ.</b> File âm thanh Anh/Mỹ cùng mô hình Whisper tiny.en chạy ngay trong trình duyệt giúp kiểm tra khớp chuỗi âm và tự ghi âm đối chiếu mà không gửi giọng nói ra ngoài.
            </li>
            <li>
              <b>Quyền riêng tư và kết nối mạng minh bạch.</b> Không tài khoản, không máy chủ lưu văn bản hay giọng nói của bạn; toàn bộ lịch sử nằm trên thiết bị, tự đồng bộ tệp cục bộ khi chạy máy cá nhân hoặc xuất/nhập JSON. Chế độ <b>Đấu trường</b> và tính năng tạo mã đồng bộ giữa hai thiết bị tùy chọn chỉ đi qua relay thời gian thực (Cloudflare Worker / Nostr công khai, không lưu trữ lịch sử) khi bạn chủ động kích hoạt; tính năng nhạc nền tùy chọn chỉ tải URL do chính bạn dán vào.
            </li>
          </ul>
        </section>

        <section className="panel">
          <h2 className="panel-title">Phím tắt thao tác</h2>
          <dl className="keys">
            <div>
              <dt>
                <kbd>⌘</kbd>
                <kbd>K</kbd> hoặc <kbd>/</kbd>
              </dt>
              <dd>Tìm kiếm từ vựng bất kỳ</dd>
            </div>
            <div>
              <dt>
                <kbd>1</kbd>–<kbd>4</kbd>
              </dt>
              <dd>Chọn đáp án trắc nghiệm trong phiên học</dd>
            </div>
            <div>
              <dt>
                <kbd>Enter</kbd>
              </dt>
              <dd>Xác nhận / Tiếp tục</dd>
            </div>
            <div>
              <dt>
                <kbd>←</kbd> <kbd>→</kbd>
              </dt>
              <dd>Chuyển từ trước / từ tiếp theo trong chi tiết từ</dd>
            </div>
            <div>
              <dt>
                <kbd>Esc</kbd>
              </dt>
              <dd>Đóng hộp thoại đang mở</dd>
            </div>
          </dl>
        </section>

        <section className="panel">
          <h2 className="panel-title">Nguồn dữ liệu &amp; Giới hạn minh bạch</h2>
          <p className="muted">
            Kho {atlas.count.toLocaleString()} mục từ gồm định nghĩa tiếng Việt, câu ví dụ đời sống và học thuật IELTS, cụm kết hợp từ (`col`) và họ từ (`fam`), kèm âm thanh UK/US và kiểm thử cấu trúc tự động. Bộ nhận dạng giọng nói Whisper tiny.en chỉ đối chiếu độ khớp chuỗi âm cục bộ, chưa thay thế đánh giá ngữ âm chuyên sâu của giáo viên bản xứ.
          </p>
          <p className="muted">
            Ứng dụng không phải bộ đề chính thức của kỳ thi IELTS và không cam kết điểm số cố định; hiệu quả đến từ việc duy trì luyện tập chủ động hằng ngày.
          </p>
        </section>

        <section className="panel">
          <h2 className="panel-title">Dành cho nhà phát triển</h2>
          <p className="muted">
            <code>data/word-atlas.json</code> và <code>.csv</code> chứa kho từ vựng gốc; thư mục <code>public/atlas</code> chứa dữ liệu phân mảnh, tranh minh họa và tệp âm thanh dùng cho giao diện web tĩnh.
          </p>
          <a className="link" href={`${REPO_URL}#readme`} target="_blank" rel="noreferrer">
            Xem tài liệu hướng dẫn <ArrowUpRight size={14} />
          </a>
        </section>
      </div>
    </div>
  );
}
