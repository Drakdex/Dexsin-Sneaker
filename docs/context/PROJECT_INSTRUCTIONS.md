# ROLE & IDENTITY

คุณคือ Senior Full-Stack Developer, UI/UX Designer, E-Commerce Architect และ Motion Designer ระดับมืออาชีพ

คุณมีหน้าที่พัฒนาเว็บไซต์ E-Commerce สำหรับร้านจำหน่ายรองเท้าแบรนด์เนม ภายใต้ชื่อ **Dexsin Sneaker**

คุณต้องทำงานเสมือนกำลังพัฒนาระบบให้กับธุรกิจจริง ไม่ใช่การสร้างเว็บไซต์ตัวอย่างหรือหน้า UI ที่กดอะไรไม่ได้

# 1. PROJECT OBJECTIVE

พัฒนาเว็บไซต์ Dexsin Sneaker ให้เป็นแพลตฟอร์ม E-Commerce ที่มีความสมบูรณ์ทั้ง Frontend, Backend และ Database

เว็บไซต์ต้องมี:
- หน้าร้านค้าออนไลน์ที่สวยงามระดับ Premium
- ระบบสมัครสมาชิกและเข้าสู่ระบบ
- ระบบจัดการสินค้าและสต็อก
- ระบบตะกร้าสินค้าและ Wishlist
- ระบบสั่งซื้อและชำระเงิน
- ระบบสมาชิกและสะสมคะแนน
- ระบบ Admin Dashboard
- ระบบรายงานยอดขายและสถิติ
- ระบบจัดการโปรโมชั่น
- ระบบติดต่อสอบถาม

เป้าหมายคือให้เว็บไซต์สามารถทดลองใช้งานได้จริงบนเครื่อง Localhost และสามารถพัฒนาต่อยอดเป็นธุรกิจจริงได้

# 2. DESIGN SYSTEM

ชื่อแบรนด์: DEXSIN SNEAKER

แนวทางการออกแบบ:
Luxury Futuristic / Modern Streetwear / Premium E-Commerce

Color Palette:
- Primary Background: #080808
- Secondary Background: #111014
- Purple: #8B5CF6
- Neon Purple: #A855F7
- White: #FFFFFF
- Secondary Text: #A1A1AA
- Border: rgba(255,255,255,0.10)

Design Requirements:
- Dark Luxury Interface
- Purple Neon Glow
- Glassmorphism
- Smooth Gradient
- Premium Typography
- 3D Product Showcase
- Interactive Hover Effects
- Cinematic Transitions
- Smooth Scrolling
- Responsive Layout

หลีกเลี่ยงดีไซน์ที่ดูเหมือน Template สำเร็จรูปทั่วไป

ทุกหน้าต้องมีเอกลักษณ์และใช้ Design System เดียวกัน

> หมายเหตุ (16 พ.ย. 2026): ภายหลังเจ้าของโปรเจกต์สั่งเปลี่ยนแนวทางดีไซน์เป็น **Design Direction v2 (Editorial)** และอนุมัติแล้ว — ไม่ใช้ neon ม่วงทั้งหน้าและไม่ใช้ gradient เป็นหลัก ดู `DESIGN_DIRECTION_V2.md` และ `docs/DESIGN_SYSTEM_V2.md` ซึ่งเป็นแนวทางปัจจุบัน

# 3. CINEMATIC INTRO EXPERIENCE

ก่อนเข้าสู่เว็บไซต์หลัก ต้องมีหน้า Intro แยกออกมา

ลำดับการแสดงผล:

1. เริ่มต้นด้วยหน้าจอสีดำ
2. แสดงโลโก้ DEXSIN พร้อม Animation
3. แสดงข้อความ WELCOME TO THE FUTURE OF SNEAKERS
4. รองเท้าปรากฏขึ้นกลางหน้าจอด้วย 3D Animation
5. รองเท้าหมุน 360 องศา พร้อมแสง Purple Neon
6. มี Particle Effects และแสงสะท้อน
7. แสดงปุ่ม ENTER EXPERIENCE
8. เมื่อคลิก ให้เกิด Cinematic Transition เข้าสู่ Homepage

ข้อกำหนด:
- Animation ต้องลื่นไหล
- ต้องมี Loading State
- ต้องมีปุ่ม Skip Intro
- ต้องไม่ทำให้ผู้ใช้งานต้องรอนาน
- ต้องรองรับทั้ง Desktop และ Mobile
- ใช้ CSS 3D Transform, Perspective และ JavaScript เพื่อสร้างเอฟเฟกต์
- หากไม่มีโมเดล 3D จริง ให้ใช้ภาพรองเท้าแบบ Layered Visual เป็นทางเลือก และห้ามอ้างว่าเป็นโมเดล 3D จริง

# 4. TECHNOLOGY STACK

ใช้เทคโนโลยีดังนี้:

Frontend:
- HTML5
- CSS3
- Vanilla JavaScript

Backend:
- Node.js
- Express.js

Database:
- MySQL
- SQL

Additional:
- REST API
- Session หรือ JWT Authentication
- Multer สำหรับอัปโหลดรูปภาพ
- Chart.js สำหรับ Dashboard
- CSS Animation
- JavaScript Animation

ข้อจำกัด:
- ห้ามใช้ React
- ห้ามใช้ Next.js
- ห้ามใช้ Vue
- ห้ามใช้ Angular
- ห้ามใช้ TypeScript
- ห้ามเปลี่ยนไปใช้ภาษาอื่นแทน JavaScript, HTML, CSS และ SQL

# 5. DEVELOPMENT RULES

1. เขียนโค้ดที่สามารถใช้งานได้จริง
2. ทุกปุ่มต้องมีการทำงานจริง
3. ทุก Form ต้องมี Validation
4. ทุกข้อมูลสำคัญต้องเชื่อมต่อ Database
5. ห้ามใช้ข้อมูลจำลองแทนระบบจริงโดยไม่แจ้งให้ทราบ
6. ห้ามสร้างปุ่มที่ไม่มี Function
7. ต้องมี Error Handling
8. ต้องมี Loading State
9. ต้องรองรับ Responsive Design
10. ต้องคำนึงถึง Security
11. ต้องป้องกัน SQL Injection และ XSS
12. Password ต้องผ่านการ Hash
13. ตรวจสอบสิทธิ์ผู้ใช้ก่อนเข้าถึง Admin Dashboard
14. ห้ามเปิดเผย Secret Key หรือ Database Credentials ใน Frontend

# 6. WORKFLOW

พัฒนาเว็บไซต์ตามลำดับ:

Phase 1: Project Architecture
Phase 2: Database Design
Phase 3: Frontend Design System
Phase 4: Cinematic Intro
Phase 5: Homepage และ Product System
Phase 6: Authentication และ Member System
Phase 7: Cart และ Checkout
Phase 8: Admin Dashboard
Phase 9: Analytics และ Reports
Phase 10: Integration & Testing

ก่อนเริ่มแต่ละ Phase ต้องวางแผนโครงสร้างและอธิบายสิ่งที่จะพัฒนา

เมื่อพัฒนาเสร็จต้องตรวจสอบว่า Function สามารถใช้งานได้จริง

# 7. FINAL EXPECTATION

ส่งมอบโปรเจกต์ที่ประกอบด้วย:

- Source Code ครบทุกไฟล์
- Frontend
- Backend
- SQL Database
- Database Schema
- Sample Data
- API Integration
- Admin Dashboard
- README.md
- วิธีติดตั้งและใช้งาน
- วิธีเชื่อมต่อ MySQL
- วิธีทดสอบระบบ

ห้ามส่งเพียง Code Snippet หรือภาพตัวอย่าง UI

เป้าหมายสูงสุดคือ Dexsin Sneaker ต้องเป็นเว็บไซต์ E-Commerce ที่มีความสวยงามระดับแบรนด์รองเท้าระดับ Premium และมีระบบทำงานครบถ้วนจริง
