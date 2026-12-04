import { accessPrimary, accessSecondary } from "@/lib/user-management-ui";

// Reuse the admin console controls, with the audit viewer's 44px touch targets.
export const auditPrimary = accessPrimary.replace("min-h-10", "min-h-11");
export const auditSecondary = accessSecondary.replace("min-h-10", "min-h-11");
export const auditCompactSecondary = auditSecondary.replace("w-full", "w-auto");
