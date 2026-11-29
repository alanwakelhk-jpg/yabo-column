import { Link, NavLink } from "@remix-run/react";
import type { ReactNode } from "react";
import type { CurrentUser } from "~/lib/auth.server";

const NAV = [
  { to: "/market", label: "鸭脖闲置" },
  { to: "/stories", label: "奇闻趣事" },
  { to: "/roast", label: "避吃榜" },
];

export default function Layout({ user, children }: { user: CurrentUser | null; children: ReactNode }) {
  return (
    <>
      <header className="topbar">
        <div className="container topbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">鸭</span>
            <span className="brand-text">鸭脖专栏</span>
          </Link>
          <nav className="nav">
            {NAV.map((n) => (
              <NavLink key={n.to} to={n.to} className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <div className="auth">
            {user ? (
              <>
                <span className="who" title={user.email}>{user.nickname}</span>
                <form method="post" action="/auth/logout">
                  <button type="submit" className="btn btn-ghost btn-sm">退出</button>
                </form>
              </>
            ) : (
              <>
                <Link to="/auth/login" className="btn btn-ghost btn-sm">登录</Link>
                <Link to="/auth/register" className="btn btn-primary btn-sm">注册</Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="container main">{children}</main>
      <footer className="footer">
        <div className="container">
          <p>鸭脖专栏 · 仅提供信息发布与沟通渠道，不参与任何交易、不提供支付功能</p>
        </div>
      </footer>
    </>
  );
}
