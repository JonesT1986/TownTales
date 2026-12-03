// Shared styles for family tree pages (the real tree and the example).
module.exports = `
.ft-note{background:#FFF3CD;border:2px solid var(--ink);padding:12px 16px;max-width:760px}
.ft-scroll{overflow-x:auto;padding:12px 4px 24px;border:2px dashed var(--rule);background:var(--card)}
.ft{--ln:#7A5A2E;display:inline-block;min-width:100%;text-align:center}
.ft ul{display:flex;justify-content:center;margin:0;padding:22px 0 0;list-style:none;position:relative}
.ft ul ul::before{content:"";position:absolute;top:0;left:50%;border-left:2px solid var(--ln);height:22px}
.ft li{position:relative;padding:22px 4px 0;list-style:none}
.ft li::before,.ft li::after{content:"";position:absolute;top:0;right:50%;width:50%;height:22px;border-top:2px solid var(--ln)}
.ft li::after{right:auto;left:50%;border-left:2px solid var(--ln)}
.ft li:only-child{padding-top:0}.ft li:only-child::before,.ft li:only-child::after{display:none}
.ft li:first-child::before,.ft li:last-child::after{border:0}
.ft li:last-child::before{border-right:2px solid var(--ln);border-radius:0 6px 0 0}
.ft li:first-child::after{border-radius:6px 0 0 0}
.ft>ul{padding-top:0}
.ft .p{display:inline-block;min-width:104px;max-width:124px;background:#FFFDF7;border:2px solid var(--ink);padding:8px 10px;text-align:center;vertical-align:top}
.ft .p b{display:block;font:700 .95rem/1.2 Georgia,serif}
.ft .p span{display:block;font-size:.85rem;color:var(--ink-2)}
.ft .p i{display:block;font-style:normal;font-size:.8rem;color:#7A5A2E;margin-top:2px}
.ft .p.hp{border-color:#7A5A2E;box-shadow:3px 3px 0 #C9A86A}
.ft .p.liv{background:var(--sunk)}
.ft .pair{display:inline-flex;align-items:center}.ft .pair .amp{width:20px;border-top:2px solid var(--ln)}
.ft-key{display:flex;gap:16px;flex-wrap:wrap;font-size:.95rem;margin-top:10px}
.ft-key .p{min-width:0;padding:2px 10px;font-size:.9rem;border:2px solid var(--ink);display:inline-block}
.ft-key .hp{border-color:#7A5A2E;box-shadow:3px 3px 0 #C9A86A}

.ft .p a{color:inherit;text-decoration:none}.ft .p a:hover b{text-decoration:underline}
.ft .p img.ph{display:block;width:44px;height:44px;object-fit:cover;margin:0 auto 4px;border:1px solid #C9A86A}
.ft .p .star{color:#7A5A2E;font-size:.8rem;font-weight:700}
.tf-row{border:2px solid var(--ink);background:var(--card);padding:12px 14px;display:grid;gap:8px;margin:0 0 12px}
.tf-row legend{font-weight:700;padding:0 6px}
.tf-res button{display:block;width:100%;text-align:left;background:#fff;border:1px solid var(--rule);padding:8px;margin-top:4px;font:inherit;cursor:pointer}
.tf-picked{font-size:.95rem;color:var(--green)}
@media print{header,footer,.crumbs,.btns,.ft-note,.ft-noprint{display:none!important}.ft-scroll{overflow:visible;border:0}}
`;
