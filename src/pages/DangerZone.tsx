import { AnimatePresence, motion } from "motion/react";
import { Lock, ShieldAlert, Unlock } from "lucide-react";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../App";
import { TweakList } from "../components/TweakList";
import { HoldButton } from "../components/ui";
import { api, DANGER_PHRASE } from "../lib/api";
import { setState, toast, useApp } from "../lib/store";

export function DangerZone({ focus, scrollRef }: { focus?: string; scrollRef: React.RefObject<HTMLDivElement | null> }) {
  const { t } = useTranslation();
  const unlocked = useApp((s) => s.settings.dangerUnlocked);
  const tweaks = useApp((s) => s.tweaks);
  const list = useMemo(() => tweaks.filter((tw) => tw.risk === "dangerous" && tw.osOk), [tweaks]);
  const [held, setHeld] = useState(false);
  const [phrase, setPhrase] = useState("");
  const setUnlocked = async (v: boolean) => {
    try {
      await api.unlockDanger(phrase, v);
      setState((s) => ({ settings: { ...s.settings, dangerUnlocked: v } }));
      setHeld(false);
      setPhrase("");
    } catch (e) {
      toast(String(e), "error");
    }
  };
  return (
    <>
      <PageHeader title={t("danger.title")} lead={t("danger.lead")} icon={<ShieldAlert size={28} color="var(--c-danger)" />}>
      </PageHeader>
      <AnimatePresence mode="wait">
        {!unlocked ? (
          <motion.section key="locked" className="panel vault" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}>
            <div className="vault-main">
              <span className="vault-icon"><Lock size={24} /></span>
              <h2>{t("danger.locked")}</h2>
              <ol className="vault-steps">
                <li data-done={held || undefined}>
                  <span>{t("danger.step1")}</span>
                  {!held && <HoldButton onDone={() => setHeld(true)} holdingLabel={t("danger.holding")}>{t("danger.hold")}</HoldButton>}
                </li>
                <li data-active={held || undefined}>
                  <span>{t("danger.typePhrase", { phrase: DANGER_PHRASE })}</span>
                  {held && (
                    <form className="row" onSubmit={(e) => { e.preventDefault(); void setUnlocked(true); }}>
                      <input className="input grow" style={{ maxWidth: 320 }} autoFocus value={phrase} onChange={(e) => setPhrase(e.target.value)} autoComplete="off" spellCheck={false} aria-label={t("danger.typePhrase", { phrase: DANGER_PHRASE })} placeholder={DANGER_PHRASE} />
                      <button className="btn danger" type="submit" disabled={phrase.trim() !== DANGER_PHRASE}>
                        <Unlock size={16} /> {t("danger.unlock")}
                      </button>
                    </form>
                  )}
                </li>
              </ol>
              <p className="faint" style={{ fontSize: "0.84rem" }}>{t("danger.restoreNote")}</p>
            </div>
            <div className="vault-list">
              <h3>{t("danger.inside", { count: list.length })}</h3>
              <ul>
                {list.map((tw) => <li key={tw.id}>{t(`tweak:${tw.id}.name`)}</li>)}
              </ul>
            </div>
          </motion.section>
        ) : (
          <motion.div key="open" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} style={{ display: "flex", flexDirection: "column", gap: "calc(var(--s) * 4)" }}>
            <div><button className="btn" onClick={() => void setUnlocked(false)}><Lock size={16} /> {t("danger.lock")}</button></div>
            <TweakList tweaks={list} scrollRef={scrollRef} focus={focus} />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
