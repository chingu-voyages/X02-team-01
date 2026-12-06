"use client";

import { useEffect, useRef } from "react";

interface FeatureVideoProps {
  src: string;
  fallbackMp4Src?: string;
  poster?: string;
  caption: string;
}

function getVideoMimeType(src: string): string {
  return src.toLowerCase().endsWith(".mp4") ? "video/mp4" : "video/webm";
}

export default function FeatureVideo({
  src,
  fallbackMp4Src,
  poster,
  caption,
}: FeatureVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    const prefersReducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    if (prefersReducedMotion) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          void video.play().catch(() => {
            // Ignore autoplay blocks if browser policy restricts it
          });
        } else {
          video.pause();
        }
      },
      { threshold: 0.35 },
    );

    observer.observe(video);
    return () => observer.disconnect();
  }, [src]);

  const mimeType = getVideoMimeType(src);

  return (
    <div className="overflow-hidden rounded-xl border border-brand-border bg-brand-surface shadow-xs">
      <video
        key={src}
        ref={videoRef}
        poster={poster}
        muted
        loop
        playsInline
        preload={poster ? "none" : "metadata"}
        aria-label={caption}
        className="aspect-video w-full object-cover"
      >
        <source src={src} type={mimeType} />
        {fallbackMp4Src && mimeType !== "video/mp4" && (
          <source src={fallbackMp4Src} type="video/mp4" />
        )}
      </video>
    </div>
  );
}
