# Word Atlas Arena Relay (Cloudflare Worker + Durable Objects)

Edge WebSocket relay nhẹ dùng gói Free của Cloudflare Workers để ghép cặp và đồng bộ tiến độ đấu trường (không lưu dữ liệu cá nhân, không khóa bí mật).

## Triển khai 1 lệnh

```bash
cd arena-worker
npx wrangler deploy
```

Sau khi triển khai, sao chép URL `https://<worker>.workers.dev` (hoặc `wss://<worker>.workers.dev`) dán vào mục **Cloudflare Edge Relay** trong trang **Đấu trường**.

