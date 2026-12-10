import type { DetailedHTMLProps, HTMLAttributes } from "react";

// JSX typing for antfu's <img-auto-parallax> web component (attributes as strings).
type ImgAutoParallaxAttributes = DetailedHTMLProps<HTMLAttributes<HTMLElement>, HTMLElement> & {
  class?: string;
  src?: string;
  alt?: string;
  "src-depth"?: string;
  strength?: string;
  "focus-depth"?: string;
  smoothing?: string;
  trigger?: string;
  "trigger-target"?: string;
  "trigger-hover-target"?: string;
  idle?: "none" | "sway";
  renderer?: "auto" | "webgpu" | "webgl" | "static";
};

declare module "react" {
  namespace JSX {
    interface IntrinsicElements {
      "img-auto-parallax": ImgAutoParallaxAttributes;
    }
  }
}
