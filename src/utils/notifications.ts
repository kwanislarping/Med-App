import { Platform } from "react-native";

const NOTIFICATION_ENABLE = true; // ต้องตรงกับค่าใน main.tsx

const CHANNEL_ID = "med";
const SOUND = "med_alert.wav";

// โหลด expo-notifications เฉพาะตอนเปิดใช้งานเท่านั้น
// (กัน error บน Expo Go ที่ SDK 53+ ไม่รองรับ push notification)
let Notifications: typeof import("expo-notifications") | null = null;

const REPEAT_MINUTES = [0, 5, 10, 15, 20, 25];

if (NOTIFICATION_ENABLE) {
  Notifications = require("expo-notifications");

  Notifications!.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export async function registerForNotificationsAsync() {
  if (!NOTIFICATION_ENABLE || !Notifications) return false;

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Medicine",
      importance: Notifications.AndroidImportance.MAX,
      sound: SOUND,
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    alert("กรุณาอนุญาตการแจ้งเตือน เพื่อให้แอปเตือนเวลาทานยาได้");
    return false;
  }

  return true;
}

/**
 * repeatDays: 0 = อาทิตย์ ... 6 = เสาร์
 * - ไม่ส่งมา / ว่าง  -> เตือนครั้งเดียวตามวันที่-เวลาใน `date`
 * - ส่งมา            -> เตือนซ้ำทุกสัปดาห์ในวันที่เลือก ที่เวลาเดียวกับ `date`
 */
export async function scheduleMedicineNotification(
  name: string,
  type: string,
  amount: string,
  date: Date,
  repeatDays?: number[],
  skipFollowUpDay?: number, // วันที่ไม่ต้องตั้งเตือนตามติด (เช็กแล้ว)
): Promise<string[]> {
  if (!NOTIFICATION_ENABLE || !Notifications) return [];

  const ids: string[] = [];

  const buildContent = (i: number) => ({
    title:
      i === 0
        ? "ถึงเวลาทานยา 💊"
        : `อย่าลืมทานยา 💊 (เตือนซ้ำครั้งที่ ${i}) ⏰`,
    body: `${name} (${type}) จำนวน ${amount} เม็ด`,
    sound: SOUND,
  });

  // ---------- เตือนซ้ำทุกสัปดาห์ ----------
  if (repeatDays && repeatDays.length > 0) {
    const baseMinutes = date.getHours() * 60 + date.getMinutes();

    for (const day of repeatDays) {
      const count = day === skipFollowUpDay ? 1 : REPEAT_MINUTES.length; // skipFollowUpDay -> เตือนครั้งเดียว
      for (let i = 0; i < count; i++) {
        const total = baseMinutes + REPEAT_MINUTES[i];
        const dayShift = Math.floor(total / 1440); // เตือนซ้ำข้ามเที่ยงคืน -> ขยับไปวันถัดไป
        const minuteOfDay = total % 1440;

        const id = await Notifications.scheduleNotificationAsync({
          content: buildContent(i),
          trigger: {
            type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
            weekday: ((day + dayShift) % 7) + 1, // expo: 1 = อาทิตย์ ... 7 = เสาร์
            hour: Math.floor(minuteOfDay / 60),
            minute: minuteOfDay % 60,
            channelId: CHANNEL_ID,
          },
        });
        ids.push(id);
      }
    }

    return ids;
  }

  // ---------- เตือนครั้งเดียว (แบบเดิม) ----------
  for (let i = 0; i < REPEAT_MINUTES.length; i++) {
    const when = new Date(date.getTime() + REPEAT_MINUTES[i] * 60 * 1000);

    const id = await Notifications.scheduleNotificationAsync({
      content: buildContent(i),
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: when,
        channelId: CHANNEL_ID,
      },
    });
    ids.push(id);
  }

  return ids;
}

export async function cancelMedicineNotification(
  notificationIds?: string | string[],
) {
  if (!NOTIFICATION_ENABLE || !Notifications || !notificationIds) return;

  const list = Array.isArray(notificationIds)
    ? notificationIds
    : [notificationIds];

  await Promise.all(
    list.map((id) => Notifications!.cancelScheduledNotificationAsync(id)),
  );
}

export async function debugScheduled(): Promise<string> {
  if (!Notifications) return "ไม่มี Notifications";
  const all = await Notifications.getAllScheduledNotificationsAsync();
  return (
    `ทั้งหมด ${all.length} ตัว\n` +
    all
      .map((n) => {
        const t: any = n.trigger;
        return `${n.content.title?.slice(0, 22)} | ป้ายยา:${
          n.content.data?.medId ? "มี" : "ไม่มี"
        } | วัน${t?.weekday ?? "-"} ${t?.hour ?? ""}:${t?.minute ?? ""}`;
      })
      .join("\n")
  );
}
