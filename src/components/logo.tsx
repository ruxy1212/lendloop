import Link from "next/link";
import Image from "next/image";

export function Logo() {
  return (
    <Link href="/" className="group flex items-center gap-2.5 outline-none">
      <Image
        src="/logo.png"
        alt="LendLoop logo"
        width={36}
        height={36}
        className="object-contain transition-transform duration-200 group-hover:scale-105"
      />
      <span className="font-display text-2xl font-normal tracking-tight text-ink">
        LendLoop
      </span>
    </Link>
  );
}
