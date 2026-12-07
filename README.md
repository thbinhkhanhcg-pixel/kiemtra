# KIỂM TRA – GitHub Pages + Google Drive

## Cách hoạt động
```
Học sinh / giáo viên ──► GitHub Pages (chỉ chứa giao diện, KHÔNG chứa đề, đáp án hay mật khẩu)
                              │  gọi API
                              ▼
                 Google Apps Script (chạy bằng tài khoản Google của bạn)
                              │  đọc/ghi
                              ▼
          Google Sheets "KIEMTRA_DULIEU" trong Google Drive của bạn
          (bảng Exams = đề thi, Attempts = bài làm, Settings = cài đặt chung)
```
GitHub Pages không chạy được máy chủ, nên việc **chấm điểm** và **ghi dữ liệu** do Apps Script đảm nhiệm. Đáp án chỉ nằm trong Google Sheets của bạn và chỉ được gửi xuống học sinh sau khi nộp bài (chế độ Bài thi).

## Bước 1. Tạo máy chủ trên Google (khoảng 10 phút)
1. Vào https://script.google.com, đăng nhập tài khoản Google sẽ **sở hữu dữ liệu**, bấm **Dự án mới**.
2. Xóa nội dung trong tệp `Code.gs`, dán toàn bộ nội dung tệp `apps-script/Code.gs` của bộ mã này.
3. Bấm biểu tượng bánh răng **Cài đặt dự án** → bật **Hiển thị tệp kê khai "appsscript.json"** → mở tệp `appsscript.json` ở danh sách bên trái, dán nội dung `apps-script/appsscript.json`.
4. Vẫn ở **Cài đặt dự án** → mục **Thuộc tính tập lệnh** → **Thêm thuộc tính**: tên `TEACHER_PASSWORD`, giá trị là mật khẩu giáo viên (dài, khó đoán). Bấm Lưu.
5. Quay lại trình soạn thảo, chọn hàm **setup** ở thanh trên, bấm **Chạy**. Cấp quyền khi Google hỏi (nếu hiện "Google chưa xác minh ứng dụng": Nâng cao → Đi tới ... (không an toàn); đây là chính script của bạn). Xem **Nhật ký thực thi**: có dòng "Xong. Dữ liệu lưu tại: https://docs.google.com/spreadsheets/..." là thành công. File Google Sheets `KIEMTRA_DULIEU` đã xuất hiện trong Drive của bạn.
6. **Triển khai** → **Tùy chọn triển khai mới** → loại **Ứng dụng web**. Đặt: *Thực thi dưới dạng*: **Tôi**; *Người có quyền truy cập*: **Bất kỳ ai**. Bấm Triển khai và **sao chép URL ứng dụng web** (dạng `https://script.google.com/macros/s/.../exec`).

Tài khoản Google Workspace của trường có thể chặn "Bất kỳ ai". Khi đó nhờ quản trị viên cho phép, hoặc dùng tài khoản Gmail cá nhân.

## Bước 2. Đưa lên GitHub
1. Tạo kho (repository) mới trên GitHub. Kho **công khai** là được vì trong kho không có bí mật nào (mật khẩu nằm ở Google, đề thi nằm ở Drive). Kho riêng tư cần gói GitHub trả phí mới dùng được Pages.
2. Mở tệp `public/config.js`, thay chuỗi rỗng bằng URL ở bước 1:
   ```js
   var KT_API = 'https://script.google.com/macros/s/XXXXXXXX/exec';
   ```
3. Tải toàn bộ thư mục này lên kho (nhánh `main`).
4. Vào **Settings → Pages → Build and deployment → Source: GitHub Actions**. Đợi tab **Actions** chạy xong (khoảng 1 phút). Địa chỉ trang sẽ là `https://TEN-GITHUB.github.io/TEN-KHO/`.
5. **Không** tải lên GitHub bất kỳ file đề thi JSON nào chứa đáp án, và không dùng bản `index.html` ngoại tuyến có nhúng đề (nó chứa đáp án).

## Bước 3. Dùng lần đầu
1. Mở `https://.../teacher.html` (hoặc bấm nút Admin ở trang chủ), đăng nhập bằng mật khẩu đã đặt.
2. Tab **Cài đặt chung**: nhập tiêu đề, dòng giới thiệu, tên trường.
3. Tab **Đề thi**: chọn file JSON ngân hàng câu hỏi để nhập (hoặc "Tạo đề trống"), bấm **Công bố**.
4. Mở trang chủ bằng điện thoại, làm thử một bài. Quay lại tab **Kết quả** xem bài vừa nộp, rồi mở Google Sheets để thấy dữ liệu trong Drive.

## Cập nhật
- **Giao diện:** sửa tệp trong `public/`, đẩy lên GitHub, Actions tự cập nhật.
- **Mã Apps Script:** dán lại `Code.gs`, rồi **Triển khai → Quản lý bản triển khai → biểu tượng bút → Phiên bản: Mới → Triển khai**. Nếu bỏ bước này, Google vẫn chạy mã cũ. URL không đổi.
- Dữ liệu không bị ảnh hưởng khi cập nhật vì nằm trong Google Sheets.

## Dữ liệu và minh chứng
- Mọi đề, bài làm (kèm bản chụp đề em đã làm, câu trả lời, điểm, giờ nộp) nằm trong Google Sheets của bạn. Mở **Tệp → Lịch sử phiên bản** để xem ai sửa gì, lúc nào, tiện cho việc làm minh chứng.
- **Giữ file Google Sheets ở chế độ riêng tư.** Bảng Exams chứa đáp án; ai có quyền xem Sheets là xem được đáp án.
- Sau mỗi kỳ thi: tab Kết quả → **Xuất CSV**, và tab Đề thi → **Sao lưu tất cả đề (JSON)**, rồi lưu vào thư mục riêng trong Drive. Có thể dùng **Tệp → Tải xuống → Microsoft Excel** ngay trên Google Sheets.
- Xóa đề sẽ xóa luôn bài làm của đề đó. Đừng bấm khi cần giữ.
- Đề và bài làm lớn: mỗi đề tối đa khoảng 180.000 ký tự (ảnh nhúng chiếm nhiều chỗ, nên dùng ảnh nhỏ).

## Giới hạn cần biết
- **Độ trễ:** mỗi thao tác 1 đến 3 giây, lần đầu sau thời gian dài không dùng có thể chậm hơn (khởi động nguội). Học sinh nên nộp bài rồi chờ màn hình kết quả.
- **Hạn mức của Google:** có giới hạn số lượt chạy đồng thời và tổng thời gian chạy mỗi ngày (khác nhau giữa Gmail cá nhân và Workspace). Lớp khoảng 40 em nộp cùng lúc thường ổn; nếu nộp lỗi, trang hiện nút **Gửi lại** và bài vẫn lưu trên máy em. Với nhiều lớp thi cùng lúc, nên chia ca. Hãy xem hạn mức hiện hành tại tài liệu "Quotas for Google Services" của Google.
- **Khóa đăng nhập:** Apps Script không biết địa chỉ IP, nên đăng nhập sai 8 lần (bất kể từ ai) sẽ khóa đăng nhập giáo viên 10 phút.
- **Chưa có tài khoản học sinh:** ai có địa chỉ trang đều làm được đề đang mở; tên và lớp do học sinh tự nhập. Nên chỉ công bố đề trong giờ thi và ẩn lại sau đó.
- Chưa có chống gian lận (chuyển tab, sao chép). Nên thi tại phòng máy có giám sát.
- Dữ liệu cá nhân (tên, lớp, bài làm) nằm trên Google Drive của người triển khai: hãy theo đúng quy định của trường về lưu trữ dữ liệu học sinh và xin sự đồng ý của phụ huynh khi cần.

## Kiểm thử
    npm install
    npm test
Kiểm tra logic chấm điểm, toàn bộ API của `Code.gs` (bằng bản giả lập Google Sheets) và chạy trang học sinh/giáo viên thật nối với bản giả lập đó. Các bài kiểm tra này **không** thay được việc thử trên Google thật sau khi triển khai (hạn mức, độ trễ, quyền truy cập, CORS).

## Cấu trúc
    public/            giao diện (đưa lên GitHub Pages): index.html, teacher.html, config.js
    apps-script/       Code.gs + appsscript.json (dán vào Google Apps Script)
    test/              kiểm thử
    .github/workflows/ tự động đưa public/ lên GitHub Pages
