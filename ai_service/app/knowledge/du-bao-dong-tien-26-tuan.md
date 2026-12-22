# Phương pháp dự báo dòng tiền 26 tuần

## Công thức số dư tuần

Ngày chốt dữ liệu là 03/12/2026; tuần 1 tính từ 03/12 đến 09/12. Số dư đầu kỳ B(0) là tiền khả dụng ban đầu. Mỗi tuần, B(k) = B(k-1) + dòng tiền vào(k) - dòng tiền ra(k) + các khoản điều chỉnh. Dòng tiền vào gồm công nợ dự kiến thu, dòng tiền ra gồm thanh toán nhà cung cấp, lương và chi phí vận hành.

## Đệm an toàn, thiếu hụt và nhu cầu vốn

- Đệm an toàn S bằng 14 ngày chi phí vận hành, tối thiểu 30 triệu đồng.
- Thiếu hụt thực tế F là phần số dư âm sâu nhất: F = max(0, -min B(k)).
- Nhu cầu vốn bổ sung N = max(0, S - min B(k)), tức đã gồm đệm an toàn. Giao diện làm tròn N lên đơn vị triệu đồng.
- Tuần phục hồi là tuần đầu tiên sau điểm đáy mà số dư trở lại trên mức đệm an toàn.

## Mô phỏng What-If

Mô phỏng What-If tính lại toàn bộ chuỗi số dư khi khách hàng trả chậm thêm một số tuần (dịch toàn bộ dòng tiền vào) hoặc phát sinh thêm chi phí ở tuần 2. Kết quả được gắn nhãn mô phỏng (Simulated), không làm thay đổi dự báo chính thức và không dùng mô hình ngôn ngữ để tính số.

## Hạn thanh toán quan trọng

Hạn thanh toán quan trọng là khoản phải trả lớn nhất có ngày cụ thể trong cửa sổ dự báo. Số ngày còn lại (slack) quyết định phương án nào giải ngân kịp: sản phẩm có thời gian giải ngân dài hơn slack bị đánh dấu trễ.
