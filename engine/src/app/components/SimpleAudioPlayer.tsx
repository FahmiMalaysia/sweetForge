import React, { useState, useEffect, useRef } from "react";
import { Play, Pause } from "lucide-react";

export const SimpleAudioPlayer = ({ url }: { url: string }) => {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [dur, setDur] = useState(0);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onTimeUpdate = () => setTime(audio.currentTime);
    const onLoaded = () => setDur(audio.duration);
    const onEnd = () => setIsPlaying(false);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("loadedmetadata", onLoaded);
    audio.addEventListener("ended", onEnd);
    return () => {
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("loadedmetadata", onLoaded);
      audio.removeEventListener("ended", onEnd);
    };
  }, []);

  const formatT = (s: number) => {
    if (isNaN(s)) return "0:00";
    const m = Math.floor(s / 60);
    const sec = Math.floor(s % 60);
    return `${m}:${sec < 10 ? '0' : ''}${sec}`;
  };

  return (
    <div className="flex items-center space-x-2 bg-[#1a1a1a] px-2 py-1 rounded">
      <audio ref={audioRef} src={url} className="hidden" />
      <button 
        onClick={() => {
          if (isPlaying) audioRef.current?.pause();
          else audioRef.current?.play();
          setIsPlaying(!isPlaying);
        }}
        className="text-[#aaa] hover:text-white"
      >
        {isPlaying ? <Pause size={12} /> : <Play size={12} />}
      </button>
      <span className="text-[10px] text-[#888]">
        {formatT(time)} / {formatT(dur)}
      </span>
    </div>
  );
};