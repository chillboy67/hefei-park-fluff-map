function pad(number) {
  return String(number).padStart(2, "0");
}

function formatDateTime(timestamp) {
  const date = new Date(timestamp);
  return [
    date.getFullYear(),
    pad(date.getMonth() + 1),
    pad(date.getDate())
  ].join("-") + " " + [pad(date.getHours()), pad(date.getMinutes())].join(":");
}

function formatMonthDay(timestamp) {
  const date = new Date(timestamp);
  return date.getMonth() + 1 + "/" + date.getDate();
}

function formatRelativeTime(timestamp) {
  const diffMs = Date.now() - timestamp;
  const diffMinutes = Math.max(1, Math.round(diffMs / 60000));
  if (diffMinutes < 60) {
    return diffMinutes + " 分钟前";
  }

  const diffHours = Math.round(diffMinutes / 60);
  if (diffHours < 24) {
    return diffHours + " 小时前";
  }

  const diffDays = Math.round(diffHours / 24);
  return diffDays + " 天前";
}

function startOfDay(timestamp) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

module.exports = {
  formatDateTime,
  formatMonthDay,
  formatRelativeTime,
  startOfDay
};
