import type { TranslationDictionary } from "./types";

export const th: TranslationDictionary = {
  nav: {
    home: "ปฏิทินกิจกรรม",
    communities: "กลุ่มความสนใจ",
    connect: "หาเพื่อน & ทีม",
    messages: "แชต",
    profile: "โปรไฟล์",
  },
  actions: {
    create: "+ สร้างใหม่",
    createEvent: "สร้างกิจกรรมในมอ",
    createListing: "โพสต์หาเพื่อน / หาทีม",
    createPost: "โพสต์ในกลุ่มความสนใจ",
    searchPlaceholder: "ค้นหากิจกรรม กลุ่ม หรือเพื่อน...",
    searchShort: "ค้นหา",
    toggleSidebar: "ย่อหรือขยายแถบเมนู",
    expandSidebar: "ขยายแถบเมนูด้านข้าง",
    collapseSidebar: "ย่อแถบเมนูด้านข้าง",
    switchLanguage: "สลับเป็นภาษาอังกฤษ",
    signOut: "กลับไปหน้าเข้าสู่ระบบ",
    viewProfile: "ดูโปรไฟล์",
    resetDemoData: "รีเซ็ตข้อมูลตัวอย่าง",
    resettingDemoData: "กำลังรีเซ็ตข้อมูล...",
    returnToLogin: "กลับไปหน้าเข้าสู่ระบบ",
    close: "ปิด",
    skipToContent: "ข้ามไปยังเนื้อหาหลัก",
    backToCommunities: "กลับไปหน้ากลุ่มความสนใจ",
    openSampleCommunity: "ดูตัวอย่างหน้ากลุ่ม",
  },
  modes: {
    casual: "สายชิลล์ & กิจกรรม",
    serious: "หาทีม & โปรเจกต์",
    casualDescription:
      "นัดตีแบด เล่นบอร์ดเกม วาดรูป นั่งคุย อ่านหนังสือ หรือหาเพื่อนทำกิจกรรมแบบสบายๆ",
    seriousDescription:
      "รวมทีมลงแข่ง แฮกกาธอน ทำโปรเจกต์ วิจัย หรือปั้นสตาร์ทอัพข้ามคณะอย่างจริงจัง",
  },
  common: {
    independentDemoNotice:
      "โปรเจกต์นักศึกษาอิสระ · ไม่ใช่เว็บไซต์ทางการของมหาวิทยาลัย",
    comingSoonInPhase3: "ข้อมูลจริงและฟีเจอร์โต้ตอบจะพร้อมใช้งานใน Phase 3",
    comingSoonInPhase4: "ระบบค้นหาเต็มรูปแบบจะพร้อมใช้งานใน Phase 4",
    emptyTitle: "ยังไม่มีรายการในหน้านี้",
    emptyDescription:
      "เมื่อเชื่อมต่อฐานข้อมูลจำลองใน Phase 2 และเปิดฟีเจอร์ใน Phase 3 รายการจริงจะแสดงที่นี่",
    loading: "กำลังโหลด...",
    languageLabel: "ภาษา",
    accountMenuLabel: "เมนูบัญชีผู้ใช้",
    placeholderUserLabel: "นักศึกษาตัวอย่าง",
    placeholderFaculty: "ICT · ปี 1",
    yearPrefix: "ปี",
    resetDemoDataSuccess: "รีเซ็ตข้อมูลตัวอย่างกลับเป็นค่าเริ่มต้นเรียบร้อยแล้ว",
    resetDemoDataError: "ไม่สามารถรีเซ็ตข้อมูลตัวอย่างได้ กรุณาลองใหม่อีกครั้ง",
    searchDialogTitle: "ค้นหาทั่วทั้งแคมปัส",
    searchDialogDescription:
      "ค้นหากิจกรรมที่กำลังจะมาถึง กลุ่มความสนใจข้ามคณะ โพสต์นัดสายชิลล์ และทีมแข่งโปรเจกต์ ระบบค้นหาเต็มรูปแบบจะเปิดใช้งานใน Phase 2–4",
    createDialogTitleEvent: "สร้างกิจกรรมในมหาวิทยาลัย",
    createDialogTitleListing: "สร้างโพสต์หาเพื่อนหรือหาทีม",
    createDialogTitlePost: "เขียนโพสต์ในกลุ่มความสนใจ",
    createDialogDescription:
      "หน้าต่างนี้เชื่อมต่อกับโครงสร้าง V7 App Shell และ Zod Validation แล้ว ระบบบันทึกข้อมูลจะเปิดใช้งานใน Phase 2–3",
  },
  pages: {
    home: {
      title: "ปฏิทินกิจกรรม",
      subtitle:
        "รวมกิจกรรม เวิร์กช็อป นัดเล่นกีฬา และงานชมรมทั่วมหิดลในที่เดียว ไม่โดนแชตดันหายอีกต่อไป",
      placeholderTitle: "ปฏิทินกิจกรรมและรายการที่กำลังจะมาถึง",
      placeholderDescription:
        "ใน Phase 3 หน้านี้จะแสดงปฏิทินรายเดือน รายการกิจกรรม ตัวกรองโหมดชิลล์/จริงจัง และปุ่มลงชื่อเข้าร่วมผ่าน IEventService",
      tokenPreviewHeading: "ระบบสีแยกโหมดกิจกรรม (Dual-Mode)",
      tokenPreviewNote:
        "แยกบรรยากาศกิจกรรมชัดเจนระหว่างสายชิลล์กับสายจริงจัง เพื่อให้นักศึกษาเลือกเข้าร่วมได้สบายใจ",
    },
    communities: {
      title: "กลุ่มความสนใจ",
      subtitle:
        "พื้นที่รวมตัวข้ามคณะตามความชอบ ทั้งกีฬา เกม วาดรูป เขียนโค้ด ดนตรี และไลฟ์สไตล์ในมอ",
      placeholderTitle: "รวมกลุ่มความสนใจข้ามคณะ",
      placeholderDescription:
        "ใน Phase 3 จะเชื่อมต่อ ICommunityService สำหรับค้นหากลุ่ม กดเข้าร่วม และดูสมาชิกแยกตามคณะ",
    },
    communityDetail: {
      subtitle:
        "บอร์ดพูดคุยพร้อมปักหมุดไม่ให้โพสต์จม กิจกรรมประจำกลุ่ม และรายชื่อสมาชิกข้ามคณะ",
      placeholderTitle: "บอร์ดกลุ่ม กิจกรรม และรายชื่อสมาชิก",
      placeholderDescription:
        "ใน Phase 3 หน้านี้จะแสดงกระทู้ปักหมุด กิจกรรมของกลุ่ม และรายชื่อสมาชิกที่กรองตามคณะได้",
    },
    connect: {
      title: "หาเพื่อน & ทีม",
      subtitle:
        "ศูนย์รวมสองโหมดในหน้าเดียว ทั้งหาเพื่อนทำกิจกรรมสายชิลล์และรับสมัครสมาชิกทีมลงแข่งหรือทำโปรเจกต์",
      placeholderTitle: "ศูนย์ค้นหาเพื่อนและทีมแบบ Dual-Mode",
      placeholderDescription:
        "ใน Phase 4 จะเชื่อมต่อ IConnectService และ IUserService พร้อมตัวกรองข้ามคณะ ทักษะ และรูปแบบการทำงาน",
      casualTabHeading: "สายชิลล์ นัดกีฬา & เพื่อนร่วมงานอดิเรก",
      seriousTabHeading: "ทีมแข่งขัน แฮกกาธอน & โปรเจกต์",
    },
    messages: {
      title: "แชต",
      subtitle:
        "คุยส่วนตัว 1 ต่อ 1 พร้อมห้องแชตกลุ่มที่สร้างให้อัตโนมัติเมื่อเข้าร่วมกิจกรรมหรือทีม",
      placeholderTitle: "แชตส่วนตัวและแชตกลุ่มกิจกรรม",
      placeholderDescription:
        "ใน Phase 4 จะเชื่อมต่อ IChatService สำหรับแชตส่วนตัว ห้องแชตกิจกรรม (event_group) และห้องแชตทีม (team_group)",
    },
    profile: {
      title: "โปรไฟล์นักศึกษา",
      subtitle:
        "ข้อมูลคณะ ความสนใจ ทักษะ แกลเลอรีภาพสไตล์ Instagram กิจกรรมที่เข้าร่วม และการตั้งค่าภาษา",
      placeholderTitle: "โปรไฟล์และกิจกรรมของคุณ",
      placeholderDescription:
        "ใน Phase 5 จะเชื่อมต่อ IUserService สำหรับแก้ไขโปรไฟล์ ดูกิจกรรมที่เข้าร่วม ทีมที่ดูแล และอัปโหลดภาพในแกลเลอรี",
      galleryTitle: "แกลเลอรีภาพ",
      galleryDescription:
        "พื้นที่โชว์งานอดิเรก ผลงานศิลปะ กีฬา และโมเมนต์ในมอแบบกริดสไตล์ Instagram (Phase 5)",
      languageSettingsTitle: "ภาษาที่แสดงผล",
      languageSettingsDescription:
        "สลับภาษาของแอประหว่างภาษาไทยและภาษาอังกฤษได้ทันที ระบบจะจดจำค่าที่คุณเลือกไว้ในเครื่อง",
    },
  },
};
