import plane from "../assets/plane.svg";
import dashboard from "../assets/dashboard.svg";
import users from "../assets/users.svg";
import bookings from "../assets/bookings.svg";
import logout from "../assets/logout.svg";
import search from "../assets/search.svg";

const icons = { plane, dashboard, users, bookings, logout, search } as const;
export type IconName = keyof typeof icons;

export function Icon({ name, size = 16 }: { name: IconName; size?: number }) {
  return <img className="icon" src={icons[name]} width={size} height={size} alt="" aria-hidden="true" />;
}
