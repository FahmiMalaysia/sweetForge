"use client";
/**
 * JoystickSettingsModal — popup "Project Data" untuk konfigurasi visual joysticks.
 *
 * Dipisah dari GameEngineUI.tsx supaya senang nak debug & upgrade.
 */
import { Database, X } from "lucide-react";
import type { JoystickSetting } from "../../../lib/types";
import { generateId, genUniqueId } from "@/lib/utils";
import { useModalClose } from "./useModalClose";

type Props = {
  open: boolean;
  onClose: () => void;
  joysticks: JoystickSetting[];
  setJoysticks: (next: JoystickSetting[] | ((prev: JoystickSetting[]) => JoystickSetting[])) => void;
};

export function JoystickSettingsModal({ open, onClose, joysticks, setJoysticks }: Props) {
  const { backdropClose, stopProp } = useModalClose(open, onClose);
  if (!open) return null;
  return (
    <div className="fixed inset-0 bg-black/60 z-50 flex items-center justify-center p-4" onClick={backdropClose}>
      <div
        className="bg-[#282828] border border-[#1a1a1a] shadow-2xl p-4 w-full max-w-lg rounded-xl flex flex-col max-h-[80vh]"
        onClick={stopProp}
      >
        <div className="flex justify-between items-center mb-4 text-white">
          <span className="text-sm font-bold uppercase tracking-widest flex items-center">
            <Database size={14} className="mr-2" /> Project Data
          </span>
          <button onClick={onClose} className="hover:text-red-400 p-1.5 -m-1.5 rounded-full active:bg-white/10" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto pr-2 space-y-6">
          {/* Joystick Visual Settings */}
          <div>
            <div className="flex justify-between items-center mb-2 px-1">
              <span className="text-[#aaa] text-[10px] font-bold uppercase tracking-wider mb-2">
                Visual Joysticks
              </span>
              <button
                onClick={() =>
                  setJoysticks([
                    ...joysticks,
                    {
                      id: genUniqueId('joy'),
                      name: `joy${joysticks.length + 1}`,
                      x: 100,
                      y: 350,
                      size: 80,
                      knobSize: 30,
                    },
                  ])
                }
                className="text-[9px] bg-[#3a3a3a] hover:bg-[#4a4a4a] px-1.5 py-1 uppercase rounded text-[#e0e0e0] tracking-wider font-bold mb-2"
              >
                + Add Joystick
              </button>
            </div>
            <div className="space-y-2">
              {joysticks.map((joy, jIdx) => (
                <div
                  key={joy.id}
                  className="bg-[#1e1e1e] p-2 rounded border border-[#333] flex flex-col space-y-3 relative"
                >
                  <button
                    onClick={() => setJoysticks(joysticks.filter((j) => j.id !== joy.id))}
                    className="absolute top-2 right-2 text-red-500 hover:text-red-400"
                  >
                    <X size={14} />
                  </button>
                  <div className="flex flex-col pr-6">
                    <span className="text-[10px] uppercase text-[#888] font-bold mb-1">Name</span>
                    <input
                      type="text"
                      className="bg-[#222] border border-[#3a3a3a] rounded px-2 py-1 text-white text-xs"
                      value={joy.name}
                      onChange={(e) => {
                        const arr = [...joysticks];
                        arr[jIdx] = { ...joy, name: e.target.value };
                        setJoysticks(arr);
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs text-[#ccc]">
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase text-[#888] font-bold mb-1">Base X</span>
                      <input
                        type="number"
                        className="bg-[#222] border border-[#3a3a3a] rounded px-2 py-1 text-white"
                        value={joy.x}
                        onChange={(e) => {
                          const arr = [...joysticks];
                          arr[jIdx] = { ...joy, x: Number(e.target.value) };
                          setJoysticks(arr);
                        }}
                      />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase text-[#888] font-bold mb-1">Base Y</span>
                      <input
                        type="number"
                        className="bg-[#222] border border-[#3a3a3a] rounded px-2 py-1 text-white"
                        value={joy.y}
                        onChange={(e) => {
                          const arr = [...joysticks];
                          arr[jIdx] = { ...joy, y: Number(e.target.value) };
                          setJoysticks(arr);
                        }}
                      />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase text-[#888] font-bold mb-1">Base Size</span>
                      <input
                        type="number"
                        className="bg-[#222] border border-[#3a3a3a] rounded px-2 py-1 text-white"
                        value={joy.size}
                        onChange={(e) => {
                          const arr = [...joysticks];
                          arr[jIdx] = { ...joy, size: Number(e.target.value) };
                          setJoysticks(arr);
                        }}
                      />
                    </div>
                    <div className="flex flex-col">
                      <span className="text-[10px] uppercase text-[#888] font-bold mb-1">Knob Size</span>
                      <input
                        type="number"
                        className="bg-[#222] border border-[#3a3a3a] rounded px-2 py-1 text-white"
                        value={joy.knobSize}
                        onChange={(e) => {
                          const arr = [...joysticks];
                          arr[jIdx] = { ...joy, knobSize: Number(e.target.value) };
                          setJoysticks(arr);
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))}
              {joysticks.length === 0 && (
                <div className="text-center text-[#555] text-xs py-2">No joysticks added.</div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
