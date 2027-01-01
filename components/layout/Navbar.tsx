"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ChevronDown, Menu, X } from "lucide-react";

import ScrollProgress from "@/components/ui/ScrollProgress";
import { PROGRAMS } from "@/lib/content";
import { isEdmingleConfigured } from "@/lib/edmingle";
import { PROGRAM_DETAIL_PAGES } from "@/lib/programDetailPage";

/** Programs dropdown: a program's own page where one exists, otherwise its section on /programs. */
const programLinks = PROGRAMS.map((p) => ({
  label: p.name,
  href: PROGRAM_DETAIL_PAGES.some((d) => d.slug === p.slug) ? `/programs/${p.slug}` : `/programs#${p.slug}`,
}));

const links = [
  { label: "Home", href: "/" },
  { label: "Programs", href: "/programs" },
  { label: "Resources", href: "/resources" },
  { label: "Blog", href: "/blog" },
  { label: "Productivity", href: "/tools", badge: "New" },
  { label: "About Us", href: "/about" },
];

/** Pages with a dark full-bleed hero the nav floats transparently over. */
const HERO_PAGES = ["/", "/programs", "/resources", "/about", "/tools"];

type LatestPost = { slug: string; title: string; publishedAt: string | null };

/** How long the nav's "new post" dot stays lit after a post's publish date. */
const NEW_POST_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

export default function Navbar() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [latestPost, setLatestPost] = useState<LatestPost | null>(null);
  const [isLatestPostRecent, setIsLatestPostRecent] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);

    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Fetched once on mount, on every page — not just "/" — since the nav's
  // Blog dot needs to know this regardless of which page someone lands on
  // first. Still a single lightweight client-side call, so every page stays
  // statically generated (nothing here runs server-side in the layout).
  useEffect(() => {
    let cancelled = false;
    fetch("/api/blog/latest-post")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const post: LatestPost | null = data?.post ?? null;
        setLatestPost(post);
        // Date.now() runs here (post-render, inside the effect), not during render.
        setIsLatestPostRecent(
          !!post?.publishedAt && Date.now() - new Date(post.publishedAt).getTime() < NEW_POST_WINDOW_MS,
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Transparent-over-hero only holds for the very top of the page — Hero's
  // own text scrolls up into the nav's band almost immediately, so this must
  // solidify on the first sign of scrolling, not partway down the hero.
  const isHeroPage = HERO_PAGES.includes(pathname);
  const isHeroOverlay = isHeroPage && !scrolled && !open;

  return (
    <>
      <ScrollProgress />

      <nav
        className={`${isHeroPage ? "fixed inset-x-0" : "sticky"} top-0 z-40 w-full border-b-2 transition-colors duration-300 ${
          isHeroOverlay
            ? "border-transparent bg-transparent"
            : `border-line bg-[#fafafa] ${scrolled ? "shadow-[0_8px_24px_rgba(17,24,39,0.08)]" : ""}`
        }`}
      >
        {pathname === "/" && latestPost ? (
          <Link
            href={`/blog/${latestPost.slug}`}
            className="flex items-center justify-center gap-2 bg-sky-400 px-6 py-2 text-center text-[13px] font-bold text-[#111827] transition hover:bg-sky-300"
          >
            <span className="hidden sm:inline">New on the blog:</span>
            <span className="truncate">{latestPost.title}</span>
            <span aria-hidden="true">→</span>
          </Link>
        ) : null}

        <div className="mx-auto flex max-w-[1400px] items-center gap-9 px-6 py-4 md:px-10 lg:px-16">
          <Link href="/" className="flex shrink-0 items-center gap-3">
            <Image
              src={isHeroOverlay ? "/brand/careerzeta-mark-white.png" : "/brand/careerzeta-mark.png"}
              alt=""
              width={632}
              height={544}
              loading="eager"
              fetchPriority="high"
              className="h-8 w-auto"
            />
            <span
              className={`font-display text-xl font-bold ${isHeroOverlay ? "text-white" : ""}`}
            >
              CareerZeta
            </span>
          </Link>

          <div className="ml-auto hidden items-center gap-6 md:flex">
            {links.map((link) =>
              link.href === "/programs" ? (
                <div key={link.href} className="group relative shrink-0">
                  <Link
                    href={link.href}
                    className={`flex items-center gap-1 text-[15px] font-semibold whitespace-nowrap transition ${
                      isHeroOverlay ? "text-white hover:text-sky-300" : "hover:text-sky-700"
                    }`}
                  >
                    {link.label}
                    <ChevronDown className="h-4 w-4 transition-transform group-focus-within:rotate-180 group-hover:rotate-180" />
                  </Link>
                  {/* pt-3 bridges the gap so the menu doesn't close while the pointer moves down to it. */}
                  <div className="invisible absolute top-full left-1/2 z-50 -translate-x-1/2 pt-3 opacity-0 transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100">
                    <div className="w-72 rounded-xl border-2 border-line bg-white p-2 text-slate-900 shadow-[0_16px_40px_rgba(17,24,39,0.14)]">
                      {programLinks.map((p) => (
                        <Link
                          key={p.href}
                          href={p.href}
                          className="block rounded-lg px-3 py-2.5 text-[15px] font-semibold transition hover:bg-sky-50 hover:text-sky-700"
                        >
                          {p.label}
                        </Link>
                      ))}
                      <Link
                        href="/programs"
                        className="mt-1 block rounded-lg border-t border-line px-3 pt-3 pb-2 text-sm font-bold text-sky-700 hover:underline"
                      >
                        View all programs →
                      </Link>
                    </div>
                  </div>
                </div>
              ) : (
              <Link
                key={link.href}
                href={link.href}
                className={`relative shrink-0 text-[15px] font-semibold whitespace-nowrap transition ${
                  isHeroOverlay ? "text-white hover:text-sky-300" : "hover:text-sky-700"
                }`}
              >
                {link.label}
                {link.badge && (
                  <sup className="ml-0.5 text-[10px] font-bold tracking-wide text-sky-400 uppercase">
                    {link.badge}
                  </sup>
                )}
                {link.href === "/blog" && isLatestPostRecent && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-2.5 h-1.5 w-1.5 rounded-full bg-sky-400"
                  />
                )}
              </Link>
              ),
            )}

            {isEdmingleConfigured() && (
              <>
                <a
                  href="#"
                  className={`loginButton login shrink-0 rounded-lg border-2 px-4 py-2.5 text-[15px] font-bold whitespace-nowrap transition-transform duration-150 hover:scale-105 ${
                    isHeroOverlay ? "border-white text-white" : "border-sky-400 text-sky-700 hover:bg-sky-50"
                  }`}
                >
                  Student Login
                </a>
                <a
                  href="#"
                  style={{ display: "none" }}
                  className={`postLogin goToAccountButton shrink-0 rounded-lg border-2 px-4 py-2.5 text-[15px] font-bold whitespace-nowrap transition-transform duration-150 hover:scale-105 ${
                    isHeroOverlay ? "border-white text-white" : "border-sky-400 text-sky-700 hover:bg-sky-50"
                  }`}
                >
                  My Account
                </a>
                <a
                  href="#"
                  style={{ display: "none" }}
                  className={`postLogin logout shrink-0 text-[15px] font-semibold whitespace-nowrap transition ${
                    isHeroOverlay ? "text-white hover:text-sky-300" : "hover:text-sky-700"
                  }`}
                >
                  Log Out
                </a>
              </>
            )}

            <Link
              href="/contact"
              className="shrink-0 rounded-lg bg-sky-400 px-5 py-3 text-[15px] font-bold whitespace-nowrap text-slate-900 transition-transform duration-150 hover:scale-105"
            >
              Contact Us
            </Link>
          </div>

          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-label={open ? "Close menu" : "Open menu"}
            aria-expanded={open}
            className={`ml-auto rounded-lg p-2 md:hidden ${isHeroOverlay ? "text-white" : ""}`}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>

        {/*
          Edmingle's signup-sdk.js binds its click handler to .loginButton.login
          once, at script-load time — if this panel (and the mobile Student
          Login link inside it) only entered the DOM once the hamburger was
          first opened, the SDK would never find it and the mobile button
          would be dead. So this always renders, just toggled by CSS, instead
          of being conditionally mounted/unmounted.
        */}
        <div className={`${open ? "block" : "hidden"} border-t-2 border-line bg-[#fafafa] px-6 pb-5 md:hidden`}>
            <div className="flex flex-col gap-1 pt-3">
              {links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-2 rounded-lg px-2 py-3 text-[15px] font-semibold transition hover:bg-white"
                >
                  {link.label}
                  {link.badge && (
                    <sup className="text-[10px] font-bold tracking-wide text-sky-500 uppercase">
                      {link.badge}
                    </sup>
                  )}
                  {link.href === "/blog" && isLatestPostRecent && (
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-sky-400" />
                  )}
                </Link>
              )).flatMap((el, i) =>
                links[i].href === "/programs"
                  ? [
                      el,
                      <div key="program-links" className="mb-1 ml-3 flex flex-col border-l-2 border-line pl-3">
                        {programLinks.map((p) => (
                          <Link
                            key={p.href}
                            href={p.href}
                            onClick={() => setOpen(false)}
                            className="rounded-lg px-2 py-2 text-sm font-medium opacity-80 transition hover:bg-white"
                          >
                            {p.label}
                          </Link>
                        ))}
                      </div>,
                    ]
                  : [el],
              )}

              {isEdmingleConfigured() && (
                <>
                  <a
                    href="#"
                    onClick={() => setOpen(false)}
                    className="loginButton login mt-2 flex items-center justify-center gap-2 rounded-lg border-2 border-sky-400 px-5 py-3 text-center text-[15px] font-bold text-sky-700 transition hover:bg-sky-50"
                  >
                    Student Login
                  </a>
                  <a
                    href="#"
                    onClick={() => setOpen(false)}
                    style={{ display: "none" }}
                    className="postLogin goToAccountButton mt-2 flex items-center justify-center gap-2 rounded-lg border-2 border-sky-400 px-5 py-3 text-center text-[15px] font-bold text-sky-700 transition hover:bg-sky-50"
                  >
                    My Account
                  </a>
                  <a
                    href="#"
                    onClick={() => setOpen(false)}
                    style={{ display: "none" }}
                    className="postLogin logout flex items-center gap-2 rounded-lg px-2 py-3 text-[15px] font-semibold transition hover:bg-white"
                  >
                    Log Out
                  </a>
                </>
              )}

              <Link
                href="/contact"
                onClick={() => setOpen(false)}
                className="mt-2 rounded-lg bg-sky-400 px-5 py-3 text-center text-[15px] font-bold text-slate-900"
              >
                Contact Us
              </Link>
            </div>
        </div>
      </nav>
    </>
  );
}
