"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { api } from "@/lib/api";
import type { SiteContact } from "@/lib/types";

// کد نماد اینماد (بدون تغییر)
const ENAMAD_HTML =
  "<a referrerpolicy='origin' target='_blank' href='https://trustseal.enamad.ir/?id=9038133&Code=JmOKXYJWuJAr640rM4WdZoFGjm3RBDHL'><img referrerpolicy='origin' src='https://trustseal.enamad.ir/logo.aspx?id=9038133&Code=JmOKXYJWuJAr640rM4WdZoFGjm3RBDHL' alt='' style='cursor:pointer' code='JmOKXYJWuJAr640rM4WdZoFGjm3RBDHL'></a>";

export default function Footer() {
  const pathname = usePathname();
  const [contact, setContact] = useState<SiteContact | null>(null);

  useEffect(() => {
    let alive = true;
    api<SiteContact>("/site-settings")
      .then((c) => alive && setContact(c))
      .catch(() => alive && setContact(null));
    return () => {
      alive = false;
    };
  }, []);

  if (pathname?.startsWith("/admin")) return null;

  const hasContact = !!(contact?.contact_email || contact?.instagram || contact?.telegram);

  return (
    <footer dir="rtl" className="border-t border-brand-sand/70 bg-brand-dark px-4 py-8 text-brand-sand">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 sm:flex-row sm:items-start sm:justify-between">
        {hasContact && (
          <section aria-label="تماس با ما">
            <h2 className="mb-3 text-base font-bold text-brand-cream">تماس با ما</h2>
            <ul className="space-y-2 text-sm">
              {contact?.contact_email && (
                <li>
                  ایمیل:{" "}
                  <a href={`mailto:${contact.contact_email}`} dir="ltr" className="hover:text-brand-gold">
                    {contact.contact_email}
                  </a>
                </li>
              )}
              {contact?.instagram && (
                <li>
                  اینستاگرام:{" "}
                  <a
                    href={`https://instagram.com/${contact.instagram}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className="hover:text-brand-gold"
                  >
                    @{contact.instagram}
                  </a>
                </li>
              )}
              {contact?.telegram && (
                <li>
                  تلگرام:{" "}
                  <a
                    href={`https://t.me/${contact.telegram}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    dir="ltr"
                    className="hover:text-brand-gold"
                  >
                    @{contact.telegram}
                  </a>
                </li>
              )}
            </ul>
          </section>
        )}

        <div className="flex items-center" dangerouslySetInnerHTML={{ __html: ENAMAD_HTML }} />
      </div>

      <p className="mt-6 text-center text-sm">ماوِلا | فراتر از زیبایی</p>
    </footer>
  );
}
