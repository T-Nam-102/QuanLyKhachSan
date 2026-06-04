# Hotel Management Web

Ứng dụng quản lý khách sạn xây bằng Next.js App Router.

## Chạy dự án

```bash
npm run dev
npm run build
npm run lint
```

Nếu chạy từ thư mục cha `Hotel management`, có thể dùng tiếp `npm run dev` vì script gốc sẽ forward vào `my-web`.

## Cấu trúc hiện tại

```text
my-web/
  app/            App Router pages, layouts, API routes, server actions
  components/     UI components dùng lại
  lib/            Helpers và storage utilities
  data/           Dữ liệu mock cục bộ
  prisma/         Schema Prisma
  services/       Lớp API cũ, hiện chỉ giữ để tham chiếu
  types/          Shared TypeScript types cũ
  scripts/        Script test/thử nghiệm cục bộ
  docs/api/       File export OpenAPI
  database/       SQL schema / seed file
```

## Ghi chú

- App chính nằm ở `my-web/`.
- `scripts/`, `docs/api/`, và `database/` là thư mục phụ trợ, không tham gia runtime app.
- `services/` và `types/` đang là lớp cũ; app hiện tại chủ yếu chạy qua `app/actions/db.ts` và `app/contexts/HotelContext.tsx`.
