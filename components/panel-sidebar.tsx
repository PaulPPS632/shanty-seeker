"use client";

import type { FC } from "react";
import type { IconSvgProps } from "@/types";

import { useEffect } from "react";
import NextLink from "next/link";
import { usePathname, useRouter } from "next/navigation";
import clsx from "clsx";

import { ThemeSwitch } from "@/components/theme-switch";
import { createClient } from "@/utils/supabase/client";
import { UsersIcon, BuildingIcon, PhoneIcon } from "@/components/icons";
import { useFavorites } from "@/utils/favorites-context";

interface NavItem {
  href: string;
  label: string;
  icon: FC<IconSvgProps>;
}

const navItems: NavItem[] = [
  { href: "/panel/personas", label: "Personas", icon: UsersIcon },
  { href: "/panel/empresas", label: "Empresas", icon: BuildingIcon },
  { href: "/panel/telefonos", label: "Teléfonos", icon: PhoneIcon },
];

export default function PanelSidebar({
  email,
  open,
  onClose,
}: {
  email: string;
  open: boolean;
  onClose: () => void;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createClient();
  const { favorites } = useFavorites();

  useEffect(() => {
    onClose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

  const handleLogout = async () => {
    await supabase.auth.signOut();
    router.push("/");
    router.refresh();
  };

  const initial = email.charAt(0).toUpperCase() || "?";

  return (
    <>
      {open && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-40 bg-black/50 md:hidden"
          onClick={onClose}
        />
      )}

      <aside
        className={clsx(
          "fixed inset-y-0 left-0 z-50 flex w-64 flex-shrink-0 -translate-x-full flex-col border-r border-divider bg-background px-4 py-6 transition-transform duration-200 ease-in-out",
          "md:relative md:z-auto md:translate-x-0",
          open && "translate-x-0",
        )}
      >
        <div className="flex items-center justify-between px-1">
          <NextLink className="flex items-center gap-2.5" href="/">
            <span className="flex h-8 w-8 items-center justify-center rounded-md bg-foreground text-sm font-bold text-background">
              S
            </span>
            <span className="text-sm font-bold">Shanty Seeker</span>
          </NextLink>
          <ThemeSwitch />
        </div>

        <nav className="mt-8 flex flex-col gap-1">
          {navItems.map((item) => {
            const active = pathname.startsWith(item.href);
            const Icon = item.icon;

            return (
              <NextLink
                key={item.href}
                className={clsx(
                  "flex items-center gap-2.5 rounded-md border px-3 py-2 text-sm font-medium transition-colors",
                  active
                    ? "border-default-600 text-foreground"
                    : "border-transparent text-default-400 hover:text-foreground",
                )}
                href={item.href}
              >
                <Icon size={15} />
                {item.label}
              </NextLink>
            );
          })}
        </nav>

        <div className="mt-6 rounded-md border border-divider px-3 py-3">
          <p className="text-[10px] font-semibold tracking-widest text-default-500">
            FAVORITOS
          </p>
          <p className="mt-1 text-sm text-default-300">
            {favorites.size} {favorites.size === 1 ? "persona guardada" : "personas guardadas"}
          </p>
        </div>

        <div className="mt-auto pt-6">
          <div className="flex items-center gap-2 px-1">
            <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-md bg-default-200 text-xs font-bold text-black">
              {initial}
            </span>
            <span className="truncate text-sm text-default-300">{email}</span>
          </div>
          <button
            className="mt-2 px-1 text-left text-xs text-default-500 transition-colors hover:text-foreground"
            onClick={handleLogout}
          >
            Cerrar sesión
          </button>
        </div>
      </aside>
    </>
  );
}
