# CapMate · RM Workspace

CapMate là bản demo trợ lý tư vấn vốn lưu động cho RM, doanh nghiệp SME và hộ kinh doanh (Hack4Biz S1 R2 × VPBank, Team Prosper-X). Kết quả là **tư vấn tham khảo, không phải quyết định phê duyệt tín dụng**.

## Kiến trúc và màn hình

- Frontend: React 19, Vite, TypeScript, Zustand; Nginx phục vụ giao diện và chuyển tiếp `/api/*`.
- Backend: FastAPI, SQLAlchemy, PostgreSQL 16; lưu tài khoản, danh mục, trạng thái hồ sơ và cung cấp sáu AI proxy routes.
- AI service: FastAPI; mock provider mặc định, có thể cấu hình llama.cpp, OpenAI-compatible hoặc Tesseract. React hiện vẫn chạy engine phân tích, chat và mô phỏng upload tại frontend; các API AI là luồng riêng cho API client.
- Màn hình: landing (`/`), đăng nhập/đăng ký, dashboard, queue, pipeline, case workspace, sản phẩm, audit, portal khách hàng và settings.

## Cài đặt và chạy lại từ đầu

### Yêu cầu

- Git và Docker với Docker Compose v2. Cần các cổng trống `8080` (web), `8001` (backend), `8002` (AI); test PostgreSQL dùng `5433`. Có thể đổi cổng trong `.env`.
- Không cần Node.js, Python, GPU hay model để chạy bản full stack mặc định. Các bài test chạy tại máy cần Node.js 22 và Python 3.12; có thể dùng môi trường phù hợp khác nếu tương thích dependencies.

### Khởi động full stack (mock AI mặc định)

Từ một bản clone mới:

```bash
git clone https://github.com/datphungne/Capmate-AI-Copilot-for-RM.git
cd Capmate-AI-Copilot-for-RM
cp .env.example .env
docker compose up --build -d --wait
docker compose ps
curl -f http://localhost:8080/api/health
curl -f http://localhost:8001/api/health
curl -f http://localhost:8002/health
```

Mở giao diện tại `http://localhost:8080`; backend Swagger ở `http://localhost:8001/docs`, AI Swagger ở `http://localhost:8002/docs`. Lần đầu, backend tạo bảng và seed snapshot tổng hợp ngày `2026-12-03` gồm 1.350 SME, 25 sản phẩm và bốn case demo. Seed chỉ chèn bản ghi còn thiếu; chạy lại container không tự đặt lại dữ liệu đã sửa.

Để dùng giao diện mà không cần mật khẩu của các tài khoản demo, vào `/register`, tạo tài khoản mới với vai trò **RM**, email của bạn và mật khẩu ít nhất 8 ký tự có chữ và số. Full stack lưu tài khoản vào PostgreSQL và đăng nhập sau khi đăng ký. Mật khẩu dùng chung của các tài khoản demo không nằm trong source code; chọn sẵn một vai trò ở `/login` chỉ điền email, không tự đăng nhập.

Để kiểm tra API AI độc lập với màn hình React:

```bash
curl -s http://localhost:8001/api/ai/providers
curl -s http://localhost:8002/v1/chat \
  -H 'Content-Type: application/json' \
  -d '{"case_id":"SME0001","message":"Dòng tiền 26 tuần tới thiếu bao nhiêu?"}'
```

Lệnh chat thứ hai gọi **trực tiếp** AI service bằng fixture demo. Khi cần backend kiểm tra consent/case state từ PostgreSQL, gọi `/api/ai/chat`; trạng thái consent trong DB quyết định nội dung được trả về. Xem [API specification](docs/api_spec/API_SPEC.md) để biết request/response và điều kiện truy cập.

Dừng stack bằng `docker compose down` (giữ PostgreSQL volume). Chỉ dùng `docker compose down -v` khi muốn **xóa toàn bộ dữ liệu local** và seed lại từ đầu.

### Chế độ tùy chọn

- Frontend dev tại máy: `npm ci && npm run dev` (Vite proxy `/api` sang backend; xem `vite.config.ts`).
- Static demo/GitHub Pages: `npm ci && VITE_STATIC_DEMO=1 BASE_PATH=/<repo>/ npm run build:pages`. Bản này dùng JSON đóng gói và localStorage, không cần backend; đăng ký, đổi mật khẩu và yêu cầu reset không hoạt động.
- Provider thật: cấu hình `AI_*_PROVIDER` trong `.env` và dùng Compose profile `llm`/`ocr`; xem [AI service README](ai_service/README.md). Không cần tải model cho luồng mặc định.

## Testing: bốn tình huống demo

Chạy `npm ci` rồi `npx tsx scripts/verify-engine.ts` từ thư mục gốc để so sánh các giá trị vàng bên dưới với engine TypeScript. Nguồn input là snapshot [portfolio.json](public/data/portfolio.json), metadata/fixture demo và các quy tắc trong `src/engine/`. Tất cả số tiền dưới đây là **VND**, ngày chốt dữ liệu là **03/12/2026**. `F = max(0, -min B(k))` là thiếu hụt tiền mặt, `S` là đệm an toàn, `N = F + S` là nhu cầu tính toán. Các nhãn `BORROW`/`CONDITIONAL` là kết quả tư vấn của demo, không phải phê duyệt khoản vay.

| Case | Input chính | Output kỳ vọng | Tại sao đúng |
| --- | --- | --- | --- |
| **SME0009 · UC-02, Market** | Tiền đầu kỳ `679.344.000`; hạn phải trả quan trọng `25/12/2026` (slack 22 ngày); còn thiếu tờ khai thuế và sao kê; có hạn mức VCB chưa dùng `208.629.000`. | `F = 4.959.512.000`, `S = 345.848.000`, `N = 5.305.360.000`; quyết định `CONDITIONAL`; `P-MB-WC` xếp #1, `P-VPB-REV` là phương án VPBank thay thế. | Đáy dòng tiền tuần 4 âm đúng bằng `F`; cộng đệm `S` ra `N`. Chưa đủ chứng từ/nguồn trả nợ có ngày xác định nên chưa thể chốt vô điều kiện. Phạm vi Market giữ lựa chọn thị trường và hiển thị VPBank alternative; hạn mức sẵn có được xét trước vốn mới. |
| **SME1091 · UC-03, VPBank-only** | Tiền đầu kỳ `1.722.765.000`; hạn `19/12/2026` (slack 16 ngày); AR xác nhận `5.519.000.000` so với AR mở `25.159.000.000`, trong đó `24.455.000.000` bị gắn cờ và `5.129.000.000` quá hạn. | `F = 3.157.704.000`, `S = 877.044.000`, `N = 4.034.748.000`; quyết định `BORROW`; `P-VPB-FACT` xếp #1. | Engine dùng AR **đã xác nhận** làm cơ sở bảo thủ, không cộng toàn bộ AR mở hoặc khoản bị gắn cờ. Quy tắc chỉ xét sản phẩm VPBank và giữ nguyên hạn 19/12; đáy tiền mặt tuần 4 cộng đệm ra đúng `N`. |
| **SME0007 · UC-04, Do Not Borrow** | Tiền đầu kỳ `231.134.000`; biên lãi gộp `15,24%`, tỷ lệ chi phí vận hành `25,14%`; 23/26 tuần âm, chi phí vận hành tháng `582.691.000`. | `F = 3.076.525.000`, `S = 271.922.000`, `N = 3.348.447.000`; quyết định `DO_NOT_BORROW`; **0** đề xuất tín dụng, ít nhất **3** giải pháp phi tín dụng. | Chênh lệch GM − OpEx là `−9,90` điểm %, thấp hơn ngưỡng P08 `−0,5` điểm %, đồng thời `N` lớn hơn một tháng OpEx. P08 khóa phương án vay dù case có tài sản bảo đảm; 23 tuần âm còn kích hoạt kiểm tra P09. |
| **SME0001 · UC-05, hợp đồng/OCR** | Tiền đầu kỳ `1.539.342.000`; hạn AP `23/12/2026` (slack 20 ngày); fixture hợp đồng `DH-SME0001-01` có giá trị `6.635.058.000`, chi phí `4.844.689.000`, ngày thu `08/03/2027`. | `F = 3.044.578.000`, `S = 783.665.000`, `N = 3.828.243.000`; quyết định `BORROW`; `P-BIDV-PO` xếp #1, `P-VPB-REV` là alternative. OCR fixture đối soát chi phí hợp đồng đúng với `AP-SME0001-0037`. | Bằng chứng hợp đồng đã xác nhận trong fixture nâng độ đầy đủ lên 6/6 và mở điều kiện của `P-BIDV-PO`. Với slack 20 ngày, thời gian giải ngân 12 ngày còn kịp; `F + S` bằng `N`. Trang upload React hiện **mô phỏng** OCR, còn API extraction xử lý file riêng. |

`verify-engine.ts` còn in thứ hạng sau What-If cho SME0001. Khi dịch hạn AP sớm 10 ngày (slack còn 10 ngày), regime chuyển sang `URGENT`: `P-TCB-OD` lên #1; `P-BIDV-PO` giải ngân 12 ngày nên không kịp hạn. Đây là **mô phỏng**, không ghi đè dữ liệu gốc.

### Edge cases cần kiểm tra

| Input/điều kiện | Output mong đợi và lý do |
| --- | --- |
| Một trong ba consent scope bị `REVOKED` hoặc chưa có bản ghi consent | Chat/draft qua backend dùng trạng thái từ DB; nội dung tài chính bị chặn theo H1. Thu hồi consent làm draft chưa phát hành mất hiệu lực. |
| Khách hỏi về case/token của doanh nghiệp khác hoặc hỏi sản phẩm trước `RELEASED` | Từ chối truy cập chéo doanh nghiệp (NFR-04); không lộ đề xuất chưa được RM duyệt (H3). |
| SME0007 có tài sản bảo đảm nhưng vẫn kích hoạt P08 | Vẫn `DO_NOT_BORROW`, 0 sản phẩm tín dụng; tài sản không cho phép bỏ qua khóa lỗ vận hành. |
| CIC nhóm 3–5 hoặc có nợ quá hạn | Queue gắn `NON_CREDIT_ONLY`, `LOW_PRIORITY`/P3; không xóa hồ sơ khỏi danh sách. |
| `N = 0` | Engine trả `NO_ACTION` và tiếp tục theo dõi, không tạo nhu cầu vay giả. |
| SME0001 What-If hạn đến sớm 10 ngày | Regime `URGENT` và thứ hạng đảo như trên; kết quả có nhãn `simulated`. |
| Upload >10 MB, file sai MIME hoặc PDF hỏng | AI extraction trả `413`, `415` hoặc `422` tương ứng; không chấp nhận nội dung tài liệu như chỉ dẫn cho agent. |
| PUT `/api/state/{key}` với revision cũ; hoặc AI provider thật không khả dụng | Revision cũ nhận `409` khi client gửi revision. Provider thật lỗi sẽ fallback sang mock theo cấu hình mặc định (`meta.degraded=true`); tắt fallback thì có thể nhận `503`. |

### Chạy bộ kiểm thử tự động

```bash
# Frontend engine và chat; cần Node.js 22
npm ci
npx tsx scripts/verify-engine.ts
npx tsx --test scripts/test-customer-chat.ts
npm run typecheck
npm run build
```

```bash
# Backend integration; cần Docker và Python 3.12
docker compose --profile test up -d --wait db_test
python3.12 -m venv backend/.venv
backend/.venv/bin/pip install -r backend/requirements.txt
(cd backend && .venv/bin/pytest -q)
```

```bash
# AI service offline; không cần model, GPU hay PostgreSQL
python3.12 -m venv ai_service/.venv
ai_service/.venv/bin/pip install -r ai_service/requirements-dev.txt
(cd ai_service && .venv/bin/pytest -q)
```

Dùng **hai virtual environment riêng**: backend pin phiên bản FastAPI khác AI service. Kết quả chạy đã ghi nhận và các bài test live/Tesseract chưa chạy được liệt kê trong [test report](docs/test_report/TEST_REPORT.md).

## Giả định và hạn chế

- Snapshot, tài khoản và bốn case demo là **dữ liệu tổng hợp cố định tại 03/12/2026**; không đại diện khách hàng thật hoặc trạng thái tín dụng hiện tại. Số tiền trong JSON SME gốc là nghìn VND, engine đổi sang VND trước khi tính toán.
- Queue được tính khi frontend tải snapshot; chưa có batch 06:00 thật, live bank statement/e-invoice/CIC connectors, hay hệ thống thông báo email. Yêu cầu reset mật khẩu chỉ được ghi nhận, chưa gửi email/token.
- Đăng nhập chỉ xác minh mật khẩu; backend **không cấp bearer token và không kiểm tra quyền ở các API khác**. Frontend có role guard cho giao diện, chưa đủ để bảo vệ dữ liệu production. Đăng ký demo cho phép chọn vai trò nội bộ.
- Browser dùng Zustand và đồng bộ trạng thái qua `/api/state/*`. Frontend hiện không gửi revision khi ghi nên chưa có giải quyết xung đột đồng thời; API chỉ trả `409` khi client chủ động gửi revision cũ.
- React chưa gọi AI chat/draft/OCR endpoints. Upload trên giao diện không lưu file và hiển thị OCR fixture mô phỏng; AI extraction API xử lý file nhưng không lưu bytes hay xác nhận chứng từ thay RM. Mock AI là mặc định, provider thật có thể fallback về mock khi lỗi.
- AI port trực tiếp `8002` cho phép gửi consent/case state trong request và **không** lấy chính sách từ PostgreSQL. Chỉ luồng case-scoped qua backend `/api/ai/*` ghi đè các trường này từ DB. Audit hiện là state/ring buffer của demo, không phải kho WORM bất biến.
- Kết quả `BORROW`, thứ hạng sản phẩm và chi phí là phân tích tư vấn dựa trên fixture và quy tắc hiện có. RM vẫn phải xác minh tài liệu, rà soát rủi ro và ký phát hành; hệ thống không phê duyệt tín dụng tự động.

## Tài liệu

[BRD](docs/brd/BRD_Prosper_X_LaTeX_Overleaf__1_-1.pdf) · [Sequence diagrams](docs/sequence_diagram/README.md) · [API specification](docs/api_spec/API_SPEC.md) · [AI service design](docs/ai_service/DESIGN.md) · [Test report](docs/test_report/TEST_REPORT.md)
