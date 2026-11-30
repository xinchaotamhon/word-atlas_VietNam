# Word Atlas Arena Relay (Cloudflare Worker + Durable Objects)

Edge WebSocket relay nhẹ dùng gói Free của Cloudflare Workers để ghép cặp và đồng bộ tiến độ đấu trường (không lưu dữ liệu cá nhân, không khóa bí mật).

## Triển khai 1 lệnh

```bash
cd arena-worker
npx wrangler deploy
```

Bản phát hành mặc định đã tích hợp sẵn máy chủ Edge Relay này để đấu 1 chạm; nếu muốn tự vận hành máy chủ riêng, triển khai Worker trên rồi dán URL `https://<worker>.workers.dev` (hoặc `wss://<worker>.workers.dev`) vào mục **Máy chủ riêng (nâng cao)** trong trang **Đấu trường**.
