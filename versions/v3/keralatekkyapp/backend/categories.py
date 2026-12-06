"""Job-title -> category tagging. One job can belong to several categories.

Category ids must match src/lib/categories.ts in the web app.
"""
import re

# (id, regex searched in the lower-cased title). Order only affects output order.
RULES = [
    ("devops", r"devops|devsecops|\bcloud\b|\baws\b|\bazure\b|\bgcp\b|kubernetes|\bk8s\b|platform engineer|"
               r"infrastructure|sys ?admin|system(s)? (admin|engineer|administrator)|release engineer|"
               r"ci/cd|terraform|\bmlops\b|\bdevsec"),
    ("sre", r"\bsre\b|site reliability|reliability engineer|observability|\bnoc\b|production support engineer"),
    ("qa", r"\bqa\b|quality (assurance|engineer|analyst)|\btest(er|ing)?\b|\bsdet\b|automation test"),
    ("ba", r"business analy|functional (analyst|consultant)|product analyst|systems analyst|requirements analyst"),
    ("marketing", r"marketing|\bseo\b|\bsem\b|content (writer|creator|strategist)|social media|digital|"
                  r"\bbrand\b|growth|copywriter|campaign|\bppc\b|performance marketer|communications"),
    ("data", r"data (engineer|analyst|scientist|architect|steward|analytics)|\bdba\b|database|\betl\b|"
             r"power ?bi|\bbi (developer|analyst|engineer)|analytics|snowflake|big data|data platform|"
             r"\bsql\b|\bsearch department\b"),
    ("aiml", r"machine learning|\bml\b|\bai\b|artificial intelligence|\bllm\b|generative|\bnlp\b|"
             r"computer vision|deep learning|data scientist|prompt engineer"),
    ("security", r"security|cyber|\bsoc\b|penetration|infosec|\bvapt\b|\bgrc\b|\biam\b|appsec"),
    ("product", r"product (manager|owner|designer|lead|strategist)|\bux\b|\bui\b|designer|"
                r"design lead|user experience"),
    ("support", r"support|help ?desk|service desk|customer (service|success|care|experience)|"
                r"\bl[123]\b|desktop engineer|technical assistance|voice process|chat process"),
    ("management", r"manager|\bhead\b|director|scrum|project lead|program|delivery lead|\bvp\b|"
                   r"vice president|team lead|\bcto\b|\bcio\b|general manager"),
    ("finance-hr", r"\bhr\b|human resource|recruit|talent|payroll|accountant|accounts|finance|financial|"
                   r"auditor|\baudit\b|taxation|treasury|procurement|people (operations|partner)|"
                   r"admin executive|office admin|\blegal\b|compliance officer"),
]
FULLSTACK = r"full[ -]?stack|\bmern\b|\bmean stack\b"
ENGINEERING = (r"software|developer|full[ -]?stack|front[ -]?end|back[ -]?end|programmer|\bjava\b|python|"
               r"\.net|\breact\b|angular|\bnode|\bphp\b|android|\bios\b|mobile|\bweb\b|\bsde\b|"
               r"application (engineer|developer)|embedded|firmware|golang|\bgo developer|flutter|"
               r"salesforce|\bsap\b|erp|architect")

_COMPILED = [(cid, re.compile(rx, re.I)) for cid, rx in RULES]
_ENG = re.compile(ENGINEERING, re.I)
_FULL = re.compile(FULLSTACK, re.I)
_ENGINEER = re.compile(r"engineer|developer|programmer", re.I)


def categorize(title: str) -> list:
    """Category ids for a job title; [] means 'other' (only visible under All roles)."""
    t = title or ""
    cats = [cid for cid, rx in _COMPILED if rx.search(t)]
    if _ENG.search(t) or (not cats and _ENGINEER.search(t)):
        cats.append("engineering")
    if _FULL.search(t):
        cats.append("fullstack")
    return cats
