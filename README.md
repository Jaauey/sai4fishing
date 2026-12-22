# บ่อตกปลาสาย 4 ฟิชชิ่ง POS (v2.5.0)

โปรเจกต์เว็บแอปขายหน้าร้านและจัดการบิล (Static Web App) สำหรับ **บ่อตกปลาสาย 4 ฟิชชิ่ง** พร้อมใช้งานบน GitHub Pages โดยไม่ต้อง Build

## โครงสร้างไฟล์

```text
sai4fishing/
├── index.html                  # โครงสร้างหน้าเว็บและ Modal ทั้งหมด (HTML)
├── assets/
│   ├── css/
│   │   └── styles.css          # สไตล์เพิ่มเติมและการพิมพ์ใบเสร็จ
│   ├── js/
│   │   ├── tailwind-config.js  # การตั้งค่าฟอนต์และชุดสี Tailwind CSS
│   │   └── app.js              # โค้ด JavaScript หลักของระบบ POS
│   └── images/
│       └── logo.jpg            # โลโก้บ่อตกปลาสาย 4 ฟิชชิ่ง
├── Code.gs                     # โค้ด Google Apps Script ฝั่งหลังบ้าน
├── Project_Handoff.md          # เอกสารส่งต่อโปรเจกต์และโครงสร้าง Google Sheets
└── README.md                   # คู่มือการใช้งานและอัปโหลดขึ้น GitHub
```

## วิธีอัปโหลดขึ้น GitHub Pages

1. แตกไฟล์ ZIP ทั้งหมดออก
2. เข้า GitHub Repository: https://github.com/Jaauey/sai4fishing
3. กด **Add file → Upload files**
4. ลากไฟล์และโฟลเดอร์ทั้งหมด (`index.html`, `assets/`, `Code.gs`, `Project_Handoff.md`, `README.md`) เข้าไป (คงโครงสร้างโฟลเดอร์เดิม)
5. กด **Commit changes**

หลังอัปโหลดแล้ว เว็บจะเปิดใช้งานได้ที่ https://jaauey.github.io/sai4fishing/ ทันที

## หมายเหตุสำคัญ

- หากเปิดทดสอบในเครื่อง แนะนำให้เปิดผ่าน Local Server (เช่น `npx serve .` หรือ Live Server) เพื่อให้ `<canvas>` วาดโลโก้ลงรูปใบเสร็จได้ตามปกติเหมือนบน GitHub Pages
- หากแก้ไข `Code.gs` กรุณาอัปเดตใน `getAppsScriptCode()` ของ `assets/js/app.js` ให้ตรงกัน และ Deploy เป็น New version ใน Google Apps Script
