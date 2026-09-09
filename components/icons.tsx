import * as React from "react";
import clsx from "clsx";

import { IconSvgProps } from "@/types";

export const Logo: React.FC<IconSvgProps> = ({
  size = 36,
  width,
  height,
  ...props
}) => (
  <svg
    fill="none"
    height={size || height}
    viewBox="0 0 32 32"
    width={size || width}
    {...props}
  >
    <path
      clipRule="evenodd"
      d="M17.6482 10.1305L15.8785 7.02583L7.02979 22.5499H10.5278L17.6482 10.1305ZM19.8798 14.0457L18.11 17.1983L19.394 19.4511H16.8453L15.1056 22.5499H24.7272L19.8798 14.0457Z"
      fill="currentColor"
      fillRule="evenodd"
    />
  </svg>
);

type PixelIconProps = {
  size?: number;
  className?: string;
};

// Pixel icon glyphs from https://pixeliconlibrary.com (@hackernoon/pixel-icon-library)
const pixelIcon =
  (glyph: string) =>
  ({ size, className }: PixelIconProps) => (
    <i
      aria-hidden="true"
      className={clsx("hn", `hn-${glyph}`, className)}
      style={size ? { fontSize: size } : undefined}
    />
  );

export const DiscordIcon = pixelIcon("discord");
export const TwitterIcon = pixelIcon("twitter");
export const GithubIcon = pixelIcon("github");
export const MoonFilledIcon = pixelIcon("moon-solid");
export const SunFilledIcon = pixelIcon("sun-solid");
export const HeartFilledIcon = pixelIcon("heart-solid");
export const UsersIcon = pixelIcon("users");
export const BuildingIcon = pixelIcon("shop-solid");
export const PhoneIcon = pixelIcon("phone-ringing-high-solid");
export const SearchIcon = pixelIcon("search");
export const ChevronDownIcon = pixelIcon("chevron-down-solid");
export const ArrowLeftIcon = pixelIcon("arrow-left-solid");
export const MenuIcon = pixelIcon("bars-solid");
export const ShareIcon = pixelIcon("share-solid");
export const ImageIcon = pixelIcon("image-solid");
