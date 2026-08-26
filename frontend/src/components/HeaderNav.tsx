"use client";

import Link from "next/link";
import { useAuth } from "../lib/auth";

export function HeaderNav(): JSX.Element {
  const { user, logout, isLoading } = useAuth();

  return (
    <header className="header">
      <Link href="/" className="header-title">
        🎫 Support Ticket &amp; SLA Tracker
      </Link>
      <div className="header-right">
        {isLoading ? null : user ? (
          <>
            <span>
              {user.name} · {user.role}
            </span>
            <button className="btn" onClick={logout}>
              Log out
            </button>
          </>
        ) : (
          <Link href="/login" className="btn btn-primary">
            Log in
          </Link>
        )}
      </div>
    </header>
  );
}
