#!/usr/bin/env python3
"""Deterministic pending -> translated/rejected, no LLM.

Rule-based relevance + type, then Argos + OpenCC for 10 locales.
Title/summary are taken only from the source text (first line / first sentences).
Processes the newest pending items up to --limit (default 25) so a run cannot
inflate the site. Failures skip the item; ingest.json is never written here.
"""
from __future__ import annotations
import argparse, json, os, re, sys, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
os.chdir(ROOT)
LOCALES = ["zh-CN", "zh-TW", "en", "ja", "ko", "ms", "vi", "fr", "es", "de"]
ARGOS = {"zh-CN": "zh", "en": "en", "ja": "ja", "ko": "ko", "ms": "ms", "vi": "vi", "fr": "fr", "es": "es", "de": "de"}
BRANDS = ["OpenAI Dots", "Meta Muse", "Grok Bot", "Always-on", "ChatGPT"]
CJK = re.compile(r"[\u3400-\u9fff]")
SENT = re.compile(r"(?<=[\.\!\?\u3002\uff01\uff1f])\s+")
LAUNCH = re.compile(
    r"\b(announc(es|ed|ing)?|launches|launched|is (now )?available|model (release|drop|card)|release notes|changelog)\b",
    re.I,
)
USAGE = re.compile(
    r"\b(I (built|made|ran|use|used|hooked|set up|shipped)|we (built|ran|use)|how (I|we|to)|workflow|playbook|quota|credits?|rate.?limit|always-?on|template|bot fleet|my bot|usage|case study|walkthrough|setup)\b"
    r"|我(用|做了|跑|搭)|工作流|额度|用量",
    re.I,
)
NEWSY = re.compile(r"\b(coverage|reported that|according to (reuters|bloomberg|the verge)|press release)\b", re.I)

def load(p, default):
    try:
        return json.loads(Path(p).read_text())
    except Exception:
        return default

def save(p, v):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    Path(p).write_text(json.dumps(v, ensure_ascii=False, indent=1) + "\n")

cfg = load("scripts/sources.json", {})
EXCL = re.compile(cfg.get("exclude") or r"^\b$", re.I)

def first_sentences(text, n=2, cap=400):
    t = re.sub(r"\s+", " ", (text or "").strip())
    if not t:
        return ""
    parts = [p.strip() for p in SENT.split(t) if p.strip()]
    s = " ".join(parts[:n]) if parts else t
    return s[:cap].rstrip()

def title_of(text):
    line = (text or "").strip().splitlines()[0].strip()
    line = re.sub(r"\s+", " ", line)
    return line[:80].rstrip(" -–—|:;,.，。")

def classify(text):
    t = text or ""
    if EXCL.search(t):
        return None, "excluded topic"
    if NEWSY.search(t) and not USAGE.search(t):
        return None, "news: coverage, not a usage case"
    if LAUNCH.search(t) and not USAGE.search(t):
        return None, "news: model launch coverage, not a usage case"
    if re.search(r"\b(quota|credits?|rate.?limit|token usage|额度|用量)\b", t, re.I):
        typ = "quota-report"
    elif re.search(r"\b(vs\.?|versus|compar(e|ison)|alternative|对比)\b", t, re.I):
        typ = "comparison"
    elif re.search(r"\b(how to|tutorial|guide|setup|playbook|template|指南|教程)\b", t, re.I):
        typ = "guide"
    else:
        typ = "field-case"
    if not USAGE.search(t) and typ == "field-case" and len(t) < 40:
        return None, "too thin to confirm a usage case"
    return typ, None

class Translator:
    def __init__(self):
        self.cache = load("content-inbox/queue/i18n_cache.json", {})
        self.dirty = False
        self.cc = None
        self.AT = None

    def _ensure(self):
        if self.AT is None:
            import argostranslate.translate as AT
            self.AT = AT
        if self.cc is None:
            import opencc
            self.cc = opencc.OpenCC("s2t")

    def _mask(self, s):
        hold = []
        out = s
        for i, b in enumerate(BRANDS):
            token = f"⟦B{i}⟧"
            if b in out:
                out = out.replace(b, token)
                hold.append((token, b))
        return out, hold

    def _unmask(self, s, hold):
        for token, b in hold:
            s = s.replace(token, b)
        return s

    def tr(self, s, src, dest):
        if not s or src == dest:
            return s
        key = f"{src}|{dest}|{s}"
        if key in self.cache:
            return self.cache[key]
        self._ensure()
        masked, hold = self._mask(s)
        try:
            got = self.AT.translate(masked, src, dest)
        except Exception:
            got = masked
        got = self._unmask(got or masked, hold)
        self.cache[key] = got
        self.dirty = True
        return got

    def bundle(self, title, summary, src_lang):
        """src_lang is 'zh' or 'en'."""
        out = {}
        if src_lang == "zh":
            zh, en_t = title, self.tr(title, "zh", "en")
            zs, en_s = summary, self.tr(summary, "zh", "en")
        else:
            en_t, en_s = title, summary
            zh, zs = self.tr(title, "en", "zh"), self.tr(summary, "en", "zh")
        self._ensure()
        out["zh-CN"] = {"title": zh, "summary": zs}
        out["zh-TW"] = {"title": self.cc.convert(zh), "summary": self.cc.convert(zs)}
        out["en"] = {"title": en_t, "summary": en_s}
        for loc, code in ARGOS.items():
            if loc in out:
                continue
            out[loc] = {"title": self.tr(en_t, "en", code), "summary": self.tr(en_s, "en", code)}
        for loc in LOCALES:
            t = out.get(loc) or {}
            if not (t.get("title") or "").strip() or not (t.get("summary") or "").strip():
                # skip this locale by copying English rather than inventing
                out[loc] = {"title": en_t, "summary": en_s}
        return out

    def flush(self):
        if self.dirty:
            save("content-inbox/queue/i18n_cache.json", self.cache)

def detect_lang(text):
    if not text:
        return "en"
    cjk = len(CJK.findall(text))
    return "zh" if cjk >= max(4, len(text) // 8) else "en"

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int, default=25)
    args = ap.parse_args()
    pending = load("content-inbox/queue/pending.json", {"items": []})
    items = list(pending.get("items") or [])
    rejected = load("content-inbox/queue/rejected.json", [])
    if not isinstance(rejected, list):
        rejected = []
    done_rej = {x.get("id") for x in rejected if isinstance(x, dict)}
    translated = load("content-inbox/queue/translated.json", {"items": []})
    existing = list(translated.get("items") or [])
    existing_ids = {x.get("id") for x in existing}

    def recency(x):
        return x.get("found_at") or x.get("date") or ""

    items.sort(key=recency, reverse=True)
    tr = Translator()
    kept, rej, skipped = [], [], 0
    for x in items:
        if len(kept) >= args.limit:
            break
        if not x.get("id") or x["id"] in existing_ids or x["id"] in done_rej:
            continue
        text = x.get("text") or ""
        typ, reason = classify(text)
        if reason:
            rejected.append({"id": x.get("id"), "url": x.get("url"), "reason": reason})
            done_rej.add(x.get("id"))
            rej.append(x.get("id"))
            continue
        title = title_of(text) or (x.get("url") or "")[:80]
        summary = first_sentences(text) or title
        if not title or not summary:
            skipped += 1
            continue
        try:
            loc = detect_lang(text)
            bundle = tr.bundle(title, summary, loc)
        except Exception as e:
            print("translate skip", x.get("id"), type(e).__name__, str(e)[:80], file=sys.stderr)
            skipped += 1
            continue
        item = {
            "id": x["id"],
            "url": x.get("url"),
            "source": x.get("source"),
            "source_name": x.get("source_name"),
            "author": x.get("author"),
            "date": x.get("date"),
            "likes": x.get("likes"),
            "product": x.get("product"),
            "type": typ,
            "media": x.get("media") or [],
            "text": text,
            "tr": bundle,
        }
        if x.get("discussion"):
            item["discussion"] = x["discussion"]
        kept.append(item)
        existing_ids.add(x["id"])
    tr.flush()
    existing.extend(kept)
    save("content-inbox/queue/translated.json", {"items": existing, "updated": datetime.datetime.now(datetime.timezone.utc).isoformat()})
    save("content-inbox/queue/rejected.json", rejected)
    # drop rejected from pending so they are not retried forever
    rej_set = set(rej)
    pending["items"] = [x for x in pending.get("items") or [] if x.get("id") not in rej_set]
    pending["updated"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    save("content-inbox/queue/pending.json", pending)
    print(json.dumps({"translated": len(kept), "rejected": len(rej), "skipped": skipped, "pending_left": len(pending["items"])}, ensure_ascii=False))

if __name__ == "__main__":
    main()
