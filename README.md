<div align="center">

<a href="https://xinchaotamhon.github.io/word-atlas_VietNam/"><img src="docs/assets/cover-v2.jpg" alt="Word Atlas (Bản đồ từ vựng) — Mỗi từ một bức tranh, thắp sáng IELTS" width="100%"></a>

# Tự học Tiếng Anh · Word Atlas (IELTS & Giao tiếp Offline)

**Mỗi từ một ngữ cảnh, ghép câu bật phản xạ — 100% thuần offline, không tài khoản, không API key chia sẻ.**

7.298 mục từ IELTS · Tranh minh họa & 24.722 cụm collocation · Phát âm Anh/Mỹ · Đặt câu theo 17 khung ngữ pháp (xem từ mới, tự nhớ từ cũ) · Mục tiêu theo số từ hoặc thời gian · FSRS & Đấu trường 2 người

[![Trải nghiệm trực tuyến](https://img.shields.io/badge/Trải_nghiệm-Word_Atlas_Online-10B981?style=flat-square&logo=githubpages)](https://xinchaotamhon.github.io/word-atlas_VietNam/)
[![Mã nguồn: MIT](https://img.shields.io/badge/Code-MIT-17283B?style=flat-square)](LICENSE)
[![Dữ liệu: CC BY 4.0](https://img.shields.io/badge/Dataset-CC_BY_4.0-AD5038?style=flat-square)](CONTENT_LICENSE.md)
[![Dự án gốc: designfuchen/word-atlas](https://img.shields.io/badge/Upstream-word--atlas-17283B?style=flat-square&logo=github)](https://github.com/designfuchen/word-atlas)

</div>

---

## 📌 Giới thiệu dự án

Dự án này là phiên bản **Việt hóa toàn diện, nâng cấp phương pháp học chủ động (Active Recall) và tối ưu hóa hiệu năng** của kho từ điển gốc [Word Atlas (词光)](https://github.com/designfuchen/word-atlas) do tác giả [@designfuchen](https://github.com/designfuchen) sáng tạo và phát triển.

Word Atlas là ứng dụng học từ vựng IELTS đột phá lấy hình ảnh và ngữ cảnh làm trọng tâm. Người học hiểu sâu nghĩa từ qua tranh vẽ trực quan, nghe phát âm giọng bản xứ để liên kết âm thanh - hình ảnh, và củng cố trí nhớ dài hạn nhờ thuật toán lặp lại ngắt quãng **FSRS** (thuật toán khoa học cùng loại với Anki thế hệ mới).

Ứng dụng tuân thủ triết lý **Local-first (ưu tiên cục bộ)**: không cần đăng ký tài khoản, không máy chủ theo dõi, toàn bộ tiến độ học tập được lưu trữ 100% riêng tư và an toàn trong trình duyệt trên thiết bị của bạn.

---

## 📊 So sánh chi tiết: Bản Việt hóa so với Bản gốc của tác giả

Dưới đây là bảng tổng hợp các điểm cải tiến và tính năng mới được bổ sung so với repository gốc `designfuchen/word-atlas`:

| Tiêu chí so sánh | Bản gốc tác giả (`designfuchen/word-atlas`) | Bản cải tiến Tiếng Việt (`xinchaotamhon/word-atlas_VietNam`) |
| :--- | :--- | :--- |
| **Ngôn ngữ giao diện (UI)** | 100% Tiếng Trung (menu, nút bấm, hướng dẫn, cài đặt, phím tắt). | **100% Tiếng Việt** tự nhiên, chỉn chu trên toàn bộ các trang (`Hôm nay`, `Từ điển`, `Luyện tập`, `Cá nhân`, `Giới thiệu`, `Cài đặt`). |
| **Phương pháp học Active Recall (Flashcard)** | Luôn hiện sẵn chữ từ vựng và nghĩa tiếng Trung, dễ gây học thụ động. | **Mặc định ẩn từ vựng & nghĩa (Flashcard Mode):** Chỉ hiện tranh minh họa để người học nhìn hình tự suy ngẫm; trang bị **nút con mắt 👁️ hé lộ đồng thời từ vựng, phiên âm quốc tế UK và nghĩa trong đúng 1 giây** kèm phát âm chuẩn UK rồi tự tắt để kích thích não bộ truy hồi trí nhớ dài hạn. |
| **Nút loa gợi ý phát âm & phiên âm (không hiện chữ)** | Chỉ có 1 nút mắt duy nhất: bấm vào là hiện tất cả cả chữ lẫn âm thanh, dễ bị lộ chính tả. | **Trang bị nút loa 🔊 riêng biệt ngay cạnh nút mắt:** Nhấp vào chỉ phát âm thanh và hé lộ phiên âm quốc tế UK (`w.ipa`), trong khi chữ tiếng Anh vẫn giấu kín (`••••••`) để rèn luyện tư duy chính tả. |
| **Chế độ học Câu ngữ cảnh (Hàng ngày & IELTS)** | Chỉ có chế độ xem từ vựng đơn lẻ, phải bấm mở từng từ mới xem được câu. | **Thanh chuyển 3 chế độ học trực tiếp:** `Từ vựng (7.298)`, `Câu Hàng ngày (7.298)`, `Ngữ cảnh IELTS (7.298)`. Chuyển đổi toàn bộ 7.298 thẻ tranh sang học câu có ẩn/hiện Active Recall: 7.298 câu Hàng ngày có đủ 7.298 bản ghi âm bản xứ (`audio/ex/`), còn 7.298 câu IELTS có 1.011 bản ghi âm bản xứ (`audio/ex2/`) và 6.287 câu còn lại dùng giọng đọc thiết bị dự phòng. |
| **Hiển thị đầy đủ các từ loại (`v.`, `n.`, `adj.`...)** | Chỉ lấy 1 từ loại đầu tiên trong `senses[0]`, bỏ sót các từ loại khác (ví dụ: `ski` bị thiếu `n.`). | **Trích xuất và hiển thị đầy đủ tất cả từ loại (`w.pos`)** trên từng thẻ từ (ví dụ: `v. n.` cho `ski`, `n.` cho `skiing`, `adj. adv. v.` cho `fast`). Luôn hiển thị để hỗ trợ phân biệt các tranh tương đồng và đoán từ trong chế độ Flashcard. |
| **Tự động phát âm thanh UK khi mở từ & xem lướt** | Phải bấm thủ công vào biểu tượng loa để nghe phát âm. | **Tự động phát âm thanh chuẩn Anh (UK)** ngay khi nhấn mở chi tiết từ vựng hoặc khi bấm nút mắt xem lướt 1s, giúp kết hợp đồng thời thị giác (nhìn tranh minh họa) và thính giác (nghe phát âm bản xứ). |
| **Cơ chế Xáo trộn (Smart Shuffle)** | Danh sách từ cố định theo thứ tự từ điển, dễ gây đoán trước từ tiếp theo. | **Tự động xáo trộn ngẫu nhiên 1 lần** mỗi khi chuyển sang chủ đề hoặc độ khó khác nhau; có nút `<Shuffle />` bấm xáo trộn bất kỳ lúc nào trên thanh công cụ lọc. |
| **Tương thích toàn diện iOS Safari / WebKit** | Sử dụng cú pháp Regex Negative Lookbehind `(?<!...)` và Service Worker controller loop khiến trang bị crash màn hình xanh trên iPhone/iPad. | **Tối ưu hóa ranh giới từ `\b` và xử lý vòng lặp Service Worker**, giúp ứng dụng tải mượt mà 100% trên mọi dòng iPhone, iPad, Android và trình duyệt WebKit. |
| **Dữ liệu & Định nghĩa toàn diện** | Dữ liệu gốc 100% Tiếng Trung (định nghĩa, câu ví dụ, collocations, tips). | **Việt hóa toàn diện 100% (Zero Chinese Remaining - v=12):** Toàn bộ 7.298 định nghĩa từ vựng, 7.298 câu ví dụ Hàng ngày, 7.298 câu IELTS, 24.722 cụm từ collocations, 7.280 mẹo ghi nhớ tips, và 19 chủ đề đều được dịch chuẩn sang tiếng Việt. Khắc phục triệt để lỗi tràn viền thẻ câu. |
| **Luyện gõ trực tiếp trên từng thẻ (v=13)** | Chỉ có thể vào trang Luyện tập riêng để gõ, không thể ôn gõ nhanh khi đang duyệt thẻ. | **Tích hợp nút bàn phím ⌨️ trên từng thẻ:** Bấm vào là mở chế độ gõ ôn tập trực tiếp, có âm thanh gõ phím, che dấu chấm `·`, phản hồi đúng/sai tức thì và tự phát âm khi hoàn thành. |
| **Bộ lọc đa cấp độ CEFR lũy tiến (v=13)** | Chỉ chọn được 1 cấp độ duy nhất tại một thời điểm. | **Bộ lọc thông minh:** Chọn độ khó cao tự động chọn tất cả độ khó thấp hơn phía dưới (ví dụ chọn B1 sẽ tự chọn cả A1, A2); hỗ trợ tích chọn linh hoạt nhiều cấp độ. |
| **Ô luyện gõ không lộ đáp án (v=14 → v=15)** | Bản gốc không có chế độ gõ ngay trên thẻ. | Ở `v=13` mỗi lần gõ là hé một chữ của đáp án; từ `v=14` ô gõ in **đúng chữ bạn vừa gõ** (tô đỏ khi sai) và **không in chữ đúng**. Từ `v=15`, gõ xong cũng **không** in lại cả câu: thẻ báo `✓ Chính xác!` · `Đúng 74 ký tự.` kèm nút `Xem câu` / `Xem từ` nếu bạn muốn xem lại. Đáp án chỉ hiện khi bạn chủ động bấm nút đó (hoặc `Đáp án` trong lúc đang gõ). |
| **Câu dài không bị cắt (v=15)** | Câu Hàng ngày/IELTS dài tới ~80 ký tự, cao hơn cả thẻ: ô gõ tràn ra ngoài và đẩy huy hiệu hoàn thành khỏi tầm nhìn. | **Ô gõ nhận phần chỗ còn lại của thẻ và tự cuộn tới chữ đang gõ**, nên câu dài vẫn gõ được mà không thứ gì lòi ra ngoài thẻ. Đo trên Chrome thật: dư **62 px** ở màn hình 390 px và **11 px** ở dòng danh sách cao 60 px. |
| **Nút ẩn hình minh họa (v=14)** | Không có. | Một nút trên thanh công cụ che **toàn bộ** tranh minh họa để luyện nhớ từ khi không còn gợi ý nào; chạm vào một thẻ để xem tranh trong **1 giây** rồi tự che lại, đúng nhịp với nút con mắt. |
| **Máy chấm phát âm (v=14)** | Không có. | Nút micro 🎤 trên từng thẻ (và trong trang chi tiết từ): bạn đọc, **máy nghe và kết luận ngay trên thẻ** — `Chuẩn`, `Gần đúng`, hay `Chưa nghe rõ` — và chỉ ra âm bị sai: *“Máy nghe ra «ship» /ʃɪp/ — đọc /ɪ/ thay vì /iː/”*. Câu ví dụ được chấm theo từng từ, từ nào máy không nghe ra thì gạch đỏ. Bộ nghe (Whisper tiny, 63 MB) chạy **ngay trong máy bạn**, tải một lần rồi dùng offline: **không giọng nói nào rời khỏi máy**, không cần tài khoản, không cần mạng. |
| **Ghi âm & so với giọng bản xứ (v=14)** | Không có. | Đường phụ, nằm trong mục gấp “Chỉ muốn nghe lại giọng mình để tự so”: ghi âm tối đa 12 giây rồi nghe **giọng bản xứ → giọng bạn** liền nhau. Bản ghi chỉ nằm trong bộ nhớ trang, không gửi đi đâu và mất khi đóng bảng. |
| **Hiển thị font chữ tiếng Việt** | Dùng font tiếng Trung làm mặc định; các ký tự có dấu phức (`ệ`, `ở`, `ữ`, `ẵ`,...) thường bị lỗi lệch dấu, vỡ chữ trên Windows/Android. | **Đã tái cấu trúc Font Stack:** Ưu tiên `Segoe UI`, `Roboto`, `-apple-system` lên đầu trong CSS và Canvas; hiển thị tiếng Việt sắc nét 100%. |
| **Tốc độ tải ảnh khi cuộn (Scroll Lag)** | Thẻ từ ra/vào màn hình bị unmount/mount liên tục; ảnh bị ẩn (`opacity: 0`) và tải lại từ đầu, gây chớp nháy và giật khung hình. | **Tích hợp RAM Memory Cache Set:** Nhớ ngay các ảnh đã tải. Khi cuộn qua lại, ảnh hiển thị **tức thì (độ trễ 0ms)**, hoàn toàn không giật. |
| **Cơ chế nạp ảnh Virtual Grid** | Dùng `loading="lazy"` chồng lên Virtual Grid khiến trình duyệt delay thêm 100-300ms; vùng đệm chỉ 4 hàng. | **Bỏ lazy-load thừa thãi, bật `decoding="async"`**; mở rộng vùng đệm quét trước (overscan buffer) lên **8 hàng**, ảnh nạp xong trước khi cuộn tới. |
| **Hiệu ứng đồ họa (GPU Load)** | Hiệu ứng fade-in kéo dài `0.5s` kèm zoom phóng to `0.8s`, làm đơ khung hình khi cuộn lướt qua nhiều card. | **Rút ngắn transition xuống `0.15s`**, loại bỏ hiệu ứng zoom nặng nề khi cuộn danh sách; tắt transition với ảnh đã có trong cache. |
| **Bản đồ sao 3D & Xuất ảnh chia sẻ** | Toàn bộ chú thích sao, cụm chủ đề và ảnh poster xuất ra bằng tiếng Trung. | Dịch nhãn sao 3D (`Chưa học`, `Đang học`, `Đã thuộc`), 19 chủ đề tiếng Việt; xuất poster vũ trụ và thẻ thành tích học tập bằng tiếng Việt. |
| **Cách thức khởi chạy trên máy** | Yêu cầu mở Terminal và gõ các lệnh npm phức tạp. | **Tích hợp sẵn file `run.cmd` (1-Click):** Chỉ cần nhấp đúp là tự bật UTF-8 và mở trình duyệt web chạy app cục bộ offline. |
| **Khả năng tương thích gói cài đặt** | Thường gặp lỗi chặn build scripts (`ERR_PNPM_IGNORED_BUILDS` của esbuild) nếu dùng pnpm v11+. | **Bổ sung sẵn `pnpm-workspace.yaml` & `pnpm-lock.yaml`**, hỗ trợ mượt mà cả `pnpm` lẫn `npm`. |
| **Gõ nghe thuần âm thanh, lọc từ loại & ngữ pháp câu** | Bấm bàn phím ⌨️ hiện nghĩa tiếng Việt kèm theo; đổi chủ đề khi đang ở Câu Hàng ngày bị nhảy về Từ vựng; chưa lọc theo V/N/Adj. | **Nghe & viết không lộ nghĩa** (gõ sai 1 chữ tự xóa về đầu để nhớ chính tả, quá 3 lần lùi 1 mốc; hoàn thành tự giữ thẻ mờ inline kèm thanh tần suất kéo thả `0..7`), giữ nguyên tab `Câu Hàng ngày` / `Ngữ cảnh IELTS` khi đổi bộ lọc, thêm **bộ lọc Từ loại (`V`, `N`, `Adj`, `Adv`...)**, **bộ lọc 17 dạng ngữ pháp** và bước chọn **6 lựa chọn ngữ pháp** (tùy chọn, không phạt khi đoán sai) ngay sau mỗi Câu Hàng ngày. |
| **Trí nhớ gián đoạn riêng từng thẻ & bảo toàn dữ liệu** | Chỉ có lịch FSRS ở luồng Hôm nay/Học; tải bản cập nhật mới dễ kẹt cache cũ nếu không đổi query link. | **Lịch nhớ riêng cho từng thẻ từ điển (`6 giờ → 1 → 2 → 4 → 7 → 15 → 30 ngày`)**: tự ẩn hoặc làm mờ thẻ đã ôn đến hạn, **sai quá 3 lần (lần thứ 4) tự lùi 1 mốc**, có thanh trượt tốc độ ôn từng thẻ (`0,25× – 2×`) và thanh tần suất `0..7`. Tự động phát hiện bản mới qua `version.json` và sao lưu song song vào **IndexedDB** giúp giữ nguyên dữ liệu học. |
| **Trang Đấu trường 2 người** | Không có. | **Đấu trường (`#/arena`)** ghép 2 người chơi với biệt danh thú cưng ngẫu nhiên qua **Cloudflare Edge Relay mặc định** (`arena-worker/`, WebSocket + Durable Objects 1 chạm), **P2P Trực tiếp** (`trystero` Nostr + WebRTC không cần máy chủ, kèm nút chuyển 1 chạm sang Edge Relay nếu NAT chặn), **đấu 2 tab cùng máy** (`BroadcastChannel`), và **link mời phòng `#/arena?room=...`**, thi nghe-viết 5 thẻ ngẫu nhiên không lộ chữ. |
| **Nhạc nền tự thêm (`Nhạc của bạn`)** | Chỉ có 7 âm thanh môi trường dựng sẵn. | Cho phép bất kỳ người dùng nào **tải tệp nhạc từ máy** (lưu offline trong **IndexedDB**) hoặc **dán liên kết nhạc trực tiếp**, đổi tên, xóa, chọn lặp 1 bài hay phát nối tiếp và tự động giảm nhỏ âm lượng khi phát âm từ vựng. |

---

## 🚀 Hướng dẫn cài đặt & Khởi chạy (Dành cho người mới)

Ứng dụng chạy hoàn toàn offline trên máy tính cá nhân hoặc có thể trải nghiệm trực tiếp tại [GitHub Pages](https://xinchaotamhon.github.io/word-atlas_VietNam/).

### Bước 1: Chuẩn bị môi trường

Hãy đảm bảo máy tính của bạn đã cài đặt:

1. **Node.js** (Phiên bản 20 trở lên): Tải bản LTS tại [nodejs.org](https://nodejs.org/).
2. **Git**: Tải tại [git-scm.com](https://git-scm.com/) (nếu dùng dòng lệnh `git clone`).

### Bước 2: Tải mã nguồn về máy

Mở Terminal / PowerShell hoặc Command Prompt và chạy lệnh:

```bash
git clone https://github.com/xinchaotamhon/word-atlas_VietNam.git
cd word-atlas_VietNam
```

*(Nếu không quen dùng Git, bạn có thể nhấn nút xanh **Code** -> **Download ZIP** ở góc trên trang GitHub này rồi giải nén thư mục).*

### Bước 3: Cài đặt thư viện phụ thuộc

Khuyên dùng trình quản lý gói **pnpm** (nhanh và tiết kiệm bộ nhớ) hoặc **npm**:

```bash
# Cài đặt pnpm (nếu máy bạn chưa có)
npm install -g pnpm

# Cài đặt các thư viện cần thiết
pnpm install
```

*(Nếu muốn dùng npm truyền thống: chỉ cần chạy lệnh `npm install`)*.

### Bước 4: Khởi chạy ứng dụng

#### 👉 Cách 1: Nhanh nhất (Dành cho Windows)

Vào thư mục dự án và **nhấp đúp chuột vào file `run.cmd`**. Trình duyệt sẽ tự động mở trang web tại địa chỉ `http://localhost:5188`.

#### 👉 Cách 2: Dùng dòng lệnh (Terminal / macOS / Linux)

Chạy lệnh sau:

```bash
pnpm run dev
# hoặc: npm run dev
```

Sau đó mở trình duyệt web và truy cập địa chỉ: **`http://localhost:5188`**.

---

## 📖 Các tính năng chính trong Tự học Tiếng Anh · Word Atlas

- **Giao diện 3 mục trọng tâm (`Hôm nay & Luyện câu` | `Từ điển` | `Đấu trường`):** Tinh gọn phần trang trí thừa để tập trung tối đa vào nhịp học hằng ngày, tra cứu/ôn thẻ 2 cột (`workbench`), và đấu trường phản xạ 2 người.
- **Luyện đặt câu theo 17 khung ngữ pháp (`Đặt câu theo khung` — 100% offline):**
  - Chọn ngẫu nhiên hoặc chỉ định 1 trong 17 khung ngữ pháp thực tế (`Đề nghị / Hỏi Modal`, `Câu điều kiện`, `Nguyên nhân / Kết quả`,...) kèm câu hỏi gợi ý giao tiếp/IELTS.
  - **Từ mới được xem** kèm IPA, phát âm và cụm `col` / họ từ `fam` sẵn có; **từ cũ đã học bị ẩn hoàn toàn mặt chữ** để buộc tự truy hồi từ trí nhớ trước khi lật đáp án.
  - Tự chấm thuần offline trong trình duyệt qua 4 trục: đúng khung ngữ pháp, dùng đúng từ cũ/từ mới (hỗ trợ biến thể hình thái), dùng cụm `col`, và độ dài/dấu câu chuẩn (kèm nghe lại câu tự đặt bằng giọng thiết bị).
- **Mục tiêu ngày linh hoạt theo Số từ hoặc Thời gian:** Tự chọn luyện theo số từ mới (`5–30` từ/ngày + FSRS đến hạn) hoặc thời lượng thực tế (`15–60` phút/ngày).
- **Phương pháp học trực quan đa giác quan:**
  - *Thị giác:* Mỗi từ có một bức tranh minh họa câu chuyện trong ví dụ đầu tiên.
  - *Thính giác:* **Tự động phát âm thanh chuẩn Anh (UK) khi mở từ hoặc hé lộ 1s**, hỗ trợ chuyển đổi giữa hai giọng đọc chuẩn Anh (Alice) và Mỹ (Sarah) cùng 6 âm thanh nền tự nhiên giúp tập trung (mưa rơi, thư viện, quán cà phê, rừng cây,...). Tự động hạ âm lượng nhạc nền (audio ducking) khi phát âm từ vựng.
  - *Vận động:* Typing Studio hỗ trợ luyện gõ phím rèn phản xạ chính tả theo chuẩn tốc độ WPM.
- **Gợi ý âm thanh & Phiên âm độc lập (Audio & IPA Hint):** Nút loa 🔊 ngay cạnh con mắt trên từng card cho phép nghe giọng đọc bản xứ và xem phiên âm quốc tế UK mà không làm lộ chữ tiếng Anh, kích thích tối đa năng lực liên tưởng âm - ký tự.
- **Học câu ngữ cảnh đa giác quan (Daily & IELTS Sentences):** Tích hợp thanh chuyển đổi 3 chế độ học ngay trên trang Từ điển. Cho phép học 7.298 câu đời sống thường nhật (đủ 7.298 bản ghi âm bản xứ) và 7.298 câu học thuật IELTS (1.011 câu có bản ghi âm bản xứ, 6.287 câu dùng giọng đọc thiết bị dự phòng) gắn liền trực tiếp với từng bức tranh minh họa, hỗ trợ ẩn câu và tự động phát âm khi hé lộ 1s.
- **Huy hiệu từ loại trực quan (Multi-POS Badges):** Hiển thị đầy đủ mọi trạng thái từ loại (`v.`, `n.`, `adj.`, `adv.`...) ngay trên từng card. Giúp người học nhận biết ngay từ loại để phân biệt các từ phái sinh có tranh vẽ tương đồng (như `ski` vừa `v.` vừa `n.` so với `skiing` là `n.`).
- **Gợi nhớ chủ động (Active Recall) & Hé lộ 1 giây:** Nhìn tranh đoán từ, tự động ẩn chữ và nghĩa để kích hoạt phản xạ tư duy; hỗ trợ nút bấm con mắt 👁️ hé lộ từ vựng, phiên âm quốc tế UK và định nghĩa trong đúng 1 giây kèm phát âm chuẩn UK để kiểm tra lại trí nhớ tức thời.
- **Xáo trộn thông minh (Smart Shuffle):** Tự động đảo ngẫu nhiên khi đổi chủ đề hoặc trình độ, loại bỏ tình trạng đoán trước thứ tự từ.
- **Thuật toán lặp lại ngắt quãng FSRS:** Sắp xếp lịch ôn tập tối ưu cho trí nhớ dài hạn, chỉ ôn những từ chuẩn bị quên.
- **Quyền riêng tư tuyệt đối:** Không cần tài khoản; hỗ trợ xuất (`Export`) và nhập (`Import`) tệp sao lưu tiến độ học tập JSON bất cứ lúc nào khi đổi máy.

---

## 🛠 Lệnh dành cho nhà phát triển

```bash
# Kiểm tra kiểu dữ liệu TypeScript
pnpm exec tsc --noEmit

# Chạy kiểm thử tự động
pnpm test

# Đóng gói bản dựng sản phẩm vào thư mục dist/
pnpm run build
```

### 🤖 Dành cho AI Agent & Lập trình viên tiếp quản

Vui lòng xem chi tiết tại [AGENTS.md](AGENTS.md) để nắm các quy chuẩn cốt lõi:

- **Quy ước đánh số Cache-Busting (`?v=N`):** Luôn dùng số nguyên tăng dần (`?v=6`, `?v=7`, `?v=8`,...), không dùng chuỗi chữ.
- **Cơ chế Active Recall & Audio:** Kiến trúc hé lộ 1s kèm âm thanh UK và phiên âm quốc tế.
- **Tương thích WebKit / Safari iOS:** Tuyệt đối không dùng regex lookbehind và service worker reload loop.

---

## 📜 Bản quyền & Ghi nhận tác giả (Licenses & Credits)

- **Mã nguồn ứng dụng:** Phát hành theo giấy phép [MIT License](LICENSE).
- **Bộ dữ liệu từ vựng, hình minh họa & file ghi âm:** Thuộc giấy phép [Creative Commons Attribution 4.0 International (CC BY 4.0)](CONTENT_LICENSE.md).
- **Tác giả gốc (Upstream Creator):** Dự án gốc được xây dựng bởi [@designfuchen](https://github.com/designfuchen) (Theo dõi trên [X · @yangleiocx3](https://x.com/yangleiocx3)).
- **Phiên bản Tiếng Việt:** Được hoàn thiện, dịch thuật và tối ưu hiệu năng bởi [xinchaotamhon](https://github.com/xinchaotamhon).

---

<div align="center">
  <i>Chúc bạn có những trải nghiệm học từ vựng trực quan và tràn đầy cảm hứng! ⭐</i>
</div>
