export const formatDateTime = () => {
  const date = new Date();
  return date.toLocaleString("bg-BG", { timeZone: "Europe/Sofia" });
};

export const processMemberStatus = (
  currentStatus: string,
  lastActivityDate: Date,
  thirtyDaysAgo: Date,
  formatDateTimeFn: () => string
) => {
  const isInactive = lastActivityDate < thirtyDaysAgo;
  let newStatus = currentStatus;
  let note = "";

  if (isInactive && currentStatus === "active") {
    newStatus = "inactive";
    note = `\n[${formatDateTimeFn()}] Системата автоматично промени статуса на "неактивен" поради липса на активност над 30 дни (последна активност: ${lastActivityDate.toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia" })}).`;
  } else if (!isInactive && currentStatus === "inactive") {
    newStatus = "active";
    note = `\n[${formatDateTimeFn()}] Системата автоматично промени статуса на "активен" поради регистрирана нова активност (последна активност: ${lastActivityDate.toLocaleDateString("bg-BG", { timeZone: "Europe/Sofia" })}).`;
  }

  return { newStatus, note };
};
