const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');
const app = express();
const port = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname)); // Trỏ về thư mục hiện tại

app.post('/api/scan', async (req, res) => {
    const { url } = req.body;
    if (!url) return res.status(400).json({ success: false, error: 'Chưa nhập Link!' });

    console.log(`>>> Đang truy cập: ${url}`);
    let browser;

    try {
        // Cấu hình Browser để chạy mượt trên Render
        browser = await puppeteer.launch({
            headless: "new",
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-dev-shm-usage',
                '--single-process', 
                '--no-zygote'
            ],
            executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || null,
        });

        const page = await browser.newPage();

        // Tối ưu: Chặn ảnh/font để load siêu tốc
        await page.setRequestInterception(true);
        page.on('request', (req) => {
            if (['image', 'stylesheet', 'font', 'media'].includes(req.resourceType())) {
                req.abort();
            } else {
                req.continue();
            }
        });

        let foundData = null;

        // Lắng nghe gói tin trả về
        page.on('response', async (response) => {
            try {
                const contentType = response.headers()['content-type'];
                if (contentType && contentType.includes('application/json')) {
                    const json = await response.json();
                    // Dấu hiệu nhận biết file đề thi
                    if (json && json.slides && Array.isArray(json.slides)) {
                        console.log(">>> Đã bắt được gói tin đề thi!");
                        foundData = json.slides;
                    }
                }
            } catch (e) {}
        });

        // Vào game và đợi tối đa 30s
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });

        // Đợi thêm chút để chắc chắn bắt được tin
        if (!foundData) await new Promise(r => setTimeout(r, 4000));

        if (foundData) {
            // Lọc dữ liệu gọn gàng
            const cleanData = foundData.map(s => {
                if (s.type === 'InfoSlide') return null; // Bỏ qua slide giới thiệu
                
                let answer = "Không có text (Nhìn hình)";
                if (s.type === "Pinpoint") answer = "[CLICK VÀO ẢNH]";
                else if (s.answers) {
                    const correct = s.answers.filter(a => a.isCorrect).map(a => a.text);
                    if (correct.length > 0) answer = correct.join(" | ");
                }

                return {
                    index: s.index + 1,
                    question: (s.question || "").replace(/\n/g, ' '),
                    answer: answer
                };
            }).filter(x => x !== null);

            res.json({ success: true, data: cleanData });
        } else {
            res.json({ success: false, error: "Không tìm thấy đề. Link sai hoặc Game chưa bắt đầu!" });
        }

    } catch (error) {
        console.error(error);
        res.json({ success: false, error: "Lỗi Server: " + error.message });
    } finally {
        if (browser) await browser.close();
    }
});

app.listen(port, () => {
    console.log(`Server đang chạy tại cổng ${port}`);
});