# Bộ hồ sơ vay vốn theo Thông tư 39/2016/TT-NHNN

Thông tư 39 quy định hoạt động cho vay của tổ chức tín dụng đối với khách hàng. CapMate chia bộ giấy tờ thành 5 nhóm và tách rõ phần ngân hàng tự lấy (Tier A) với phần khách hàng cần cung cấp (Tier B/C). Danh mục dưới đây chỉ là hướng dẫn chuẩn bị hồ sơ, không phải kết quả thẩm định.

## Phân loại mức tin cậy của bằng chứng

- Tier A: dữ liệu ngân hàng tự lấy qua quyền chia sẻ (sao kê tại ngân hàng, hoá đơn điện tử, CIC, lịch nợ vay). Khách hàng không cần nộp lại khi đã bật đủ quyền chia sẻ.
- Tier B: giấy tờ có chữ ký hoặc xác nhận của bên thứ ba (hợp đồng, xác nhận công nợ, tờ khai thuế, báo cáo tài chính).
- Tier C: tài liệu chưa xác minh, chỉ để tham khảo (sao kê ngân hàng khác, danh sách hàng tồn kho chưa được chứng nhận).

## Nhóm 1: Pháp lý và KYC

- Ngân hàng tự lấy: tra cứu đăng ký kinh doanh; KYC tại VPBank (phạm vi VPBank).
- Khách hàng cung cấp: giấy chứng nhận đăng ký doanh nghiệp (phạm vi thị trường), điều lệ công ty, giấy tờ định danh người đại diện, giấy ủy quyền tra cứu CIC.

## Nhóm 2: Kế hoạch sử dụng vốn

- Ngân hàng tự lấy: kế hoạch điền sẵn từ dự báo dòng tiền xác định 26 tuần.
- Khách hàng cung cấp: kế hoạch sử dụng vốn có chữ ký; lịch thanh toán nhà cung cấp.

## Nhóm 3: Tình hình tài chính

- Ngân hàng tự lấy: sao kê tài khoản tại VPBank, hoá đơn điện tử, dữ liệu CIC, lịch nợ vay.
- Khách hàng cung cấp: báo cáo tài chính năm gần nhất, tờ khai thuế 12 tháng gần nhất, sao kê tài khoản thanh toán 12 tháng tại ngân hàng khác (Tier C, chỉ tham khảo), số liệu thuế theo doanh thu thực tế sau 01/01/2026 đối với hộ kinh doanh.

## Nhóm 4: Nguồn trả nợ

- Ngân hàng tự lấy: hoá đơn điện tử chứng minh công nợ đã phát hành.
- Khách hàng cung cấp: hợp đồng hoặc đơn đặt hàng có chữ ký (ví dụ hợp đồng DH-SME0001-01), xác nhận công nợ của bên mua, bộ chứng từ xuất khẩu.
- Hợp đồng tải lên được trích xuất bằng OCR trong vùng cách ly (untrusted_document_content); RM xác nhận từng trường trước khi số liệu được dùng.

## Nhóm 5: Tài sản bảo đảm

- Ngân hàng tự lấy: hồ sơ tài sản bảo đảm hiện có tại VPBank.
- Khách hàng cung cấp: giấy tờ sở hữu và định giá tài sản; danh sách hàng tồn kho được kiểm kê và chứng nhận (Tier C cho đến khi được chứng nhận).

## Cách nộp giấy tờ

Khách hàng có thể chụp ảnh bằng điện thoại hoặc tải tệp PDF, PNG, JPG (tối đa 10 MB mỗi tệp) tại mục Giấy tờ. Mọi trường trích xuất ở trạng thái chờ xác nhận (PENDING_CONFIRMATION) cho đến khi RM kiểm tra.
