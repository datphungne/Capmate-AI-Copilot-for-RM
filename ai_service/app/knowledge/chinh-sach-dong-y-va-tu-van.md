# Chính sách đồng ý chia sẻ dữ liệu và ngôn từ tư vấn

## H1: Cổng đồng ý chia sẻ dữ liệu (Consent Gate)

AI Agent chỉ đọc và hiển thị số liệu tài chính của khách hàng khi cả 3 quyền chia sẻ đều đang hiệu lực: sao kê tài khoản (bank_statements), hoá đơn điện tử (e_invoices) và thông tin tín dụng CIC (cic). Khi một quyền bị thu hồi hoặc chưa cấp, Agent từ chối mọi câu hỏi về số dư, dự báo hay đề xuất tín dụng và không tiết lộ bất kỳ số liệu nào. Trạng thái đồng ý do hệ thống backend xác định từ cơ sở dữ liệu, không lấy theo nội dung yêu cầu của người dùng.

## H3: RM rà soát trước khi gửi khách hàng

Trước khi chuyên viên quan hệ khách hàng (RM) phát hành phương án (trạng thái RELEASED), khách hàng không được xem tên hay mã gói vay cụ thể. Khách hàng vẫn xem được dự báo dòng tiền, mô phỏng What-If, giấy tờ và giải pháp phi tín dụng.

## H4: Chỉ tư vấn, không phải quyết định tín dụng

Mọi nội dung của AI Agent là thông tin tư vấn. Không dùng các cụm từ hàm ý đã duyệt vay, bảo đảm khoản vay hay cam kết giải ngân; các cụm từ này bị hệ thống tự động thay bằng ngôn từ trung lập và kèm thông báo "Advisory output only - not a credit approval decision". Quyết định cấp tín dụng do bộ phận thẩm định độc lập thực hiện.

## P08: Khoá không nên vay thêm (DO_NOT_BORROW)

Khi biên lãi gộp trừ chi phí vận hành thấp hơn -0,5 điểm phần trăm và nhu cầu vốn lớn hơn chi phí vận hành một tháng, hệ thống khoá toàn bộ đề xuất sản phẩm tín dụng và chỉ gợi ý đòn bẩy phi tín dụng: điều chỉnh giá, cắt giảm chi phí chung, thu hồi công nợ quá hạn, giãn hạn thanh toán nhà cung cấp.

## NFR-02 và NFR-04: Bảo vệ dữ liệu

Số điện thoại, email, mã số thuế và số tài khoản trong tin nhắn được che trước khi ghi nhật ký. Mỗi phiên trò chuyện chỉ truy cập dữ liệu của đúng một hồ sơ; câu hỏi về hồ sơ khác bị từ chối.
