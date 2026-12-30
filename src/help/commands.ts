import type { Messages } from "../i18n/locales/en"

// Examples are also the actual input copied into the Markdown tool.
export const helpTopics = (m: Messages) => [
  {
    title: m.quick,
    intro: m.stylesIntro,
    entries: [
      [m.mdHeading, "# " + m.note],
      [m.bold, "**" + m.result + "**"],
      [m.italic, "*" + m.focus + "*"],
      [m.strike, "~~" + m.old + "~~"],
      [m.mono, "`cache_key`"],
      [m.mdQuote, "> " + m.condition],
      [m.mdCode, "~~~js\nconst r = 2\n~~~"],
      [m.mdTask, "- [x] " + m.result],
      [m.combined, "**" + m.note + "**" + m.comma + "$x>0$"],
    ],
  },
  {
    title: m.textMath,
    entries: [
      [m.mixed, `${m.area}$\\pi r^2$`],
      [m.block, "$$\\frac{a+b}{c}$$"],
      [m.mathText, `$\\text{${m.speed}}=\\frac{d}{t}$`],
      [m.inline, "\\(a^2+b^2=c^2\\)"],
      [m.multiline, "\\[\\sum_{k=1}^{n}k=\\frac{n(n+1)}{2}\\]"],
    ],
  },
  {
    title: m.syntax,
    intro: m.syntaxIntro,
    entries: [
      [m.scripts, "$x_{i+1}^{2}$"],
      [m.fraction, "$\\frac{a+b}{c}$"],
      [m.roots, "$\\sqrt{x}+\\sqrt[3]{y}$"],
      [m.localColor, "$\\sqrt{\\textcolor{#6741d9}{\\pi}}$"],
      [m.operators, "$a\\times b\\div c\\pm d$"],
      [m.brackets, "$\\left(\\frac{a}{b}\\right)^2$"],
      [m.norms, "$\\lvert x\\rvert+\\lVert v\\rVert$"],
      [m.spaces, `$\\text{${m.sample}}+1$`],
      [m.spacing, "$a\\,b\\quad c\\qquad d$"],
    ],
  },
  {
    title: m.calculus,
    entries: [
      [m.trig, "$\\sin^2 x+\\cos^2 x=1$"],
      [m.log, "$\\log_a b=\\frac{\\ln b}{\\ln a}$"],
      [m.sums, "$\\sum_{n=1}^{\\infty}\\frac{1}{n^2}$"],
      [m.product, "$\\prod_{i=1}^{n} i=n!$"],
      [m.limit, "$\\lim_{x\\to 0}\\frac{\\sin x}{x}=1$"],
      [m.integral, "$\\int_0^1 x^2\\,dx=\\frac{1}{3}$"],
      [m.multiIntegral, "$\\iint_D f(x,y)\\,dx\\,dy$"],
      [m.partialDerivative, "$\\frac{\\partial f}{\\partial x}$"],
      [m.gradient, "$\\nabla f$"],
    ],
  },
  {
    title: m.matrices,
    intro: m.matricesIntro,
    entries: [
      [m.pmatrix, "$$\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}$$"],
      [m.bmatrix, "$$\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}$$"],
      [m.det, "$$\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}$$"],
      [m.cases, "$$f(x)=\\begin{cases}x & x\\ge 0\\\\-x & x<0\\end{cases}$$"],
      [m.aligned, "$$\\begin{aligned}a&=b+c\\\\&=d\\end{aligned}$$"],
      [m.binomial, "$\\binom{n}{k}$"],
    ],
  },
  {
    title: m.letters,
    entries: [
      [m.greek, "$\\alpha+\\beta=\\gamma$"],
      [m.variants, "$\\pi\\quad\\Pi\\quad\\varpi$"],
      [m.angle, "$\\angle ABC=90^\\circ$"],
      [m.vector, "$\\vec{v}=\\overrightarrow{AB}$"],
      [m.accents, "$\\hat{x}\\quad\\bar{x}\\quad\\dot{x}$"],
      [m.mathBold, "$\\mathbf{v}$"],
      [m.blackboard, "$x\\in\\mathbb{R}$"],
      [m.calligraphic, "$\\mathcal{F}(x)$"],
    ],
  },
  {
    title: m.sets,
    entries: [
      [m.comparison, "$a\\le b\\ne c\\ge d$"],
      [m.identity, "$x\\approx y\\quad a\\equiv b$"],
      [m.membership, "$x\\in A\\quad B\\ne\\emptyset$"],
      [m.operations, "$A\\cap B\\subseteq A\\cup B$"],
      [m.logic, "$\\forall x\\,\\exists y$"],
      [m.arrows, "$a\\to b\\Rightarrow c$"],
      [m.equivalent, "$P\\iff Q$"],
    ],
  },
] as const

// Named symbol and delimiter commands of MathJax 4.1.3 base + ams.
// This is a search index, never a parser allowlist. Each entry is tested.
export const symbols = `
AA aleph alpha amalg And angle approx approxeq arrowvert Arrowvert ast asymp backepsilon
backprime backsim backsimeq backslash barwedge Bbbk because beta beth between bigcap bigcirc
bigcup bigodot bigoplus bigotimes bigsqcup bigstar bigtriangledown bigtriangleup biguplus bigvee
bigwedge blacklozenge blacksquare blacktriangle blacktriangledown blacktriangleleft
blacktriangleright bot bowtie Box boxdot boxminus boxplus boxtimes bracevert bullet bumpeq Bumpeq
cap Cap cdot cdotp cdots centerdot checkmark chi circ circeq circlearrowleft circlearrowright
circledast circledcirc circleddash circledR circledS clubsuit colon complement cong coprod cup
Cup curlyeqprec curlyeqsucc curlyvee curlywedge curvearrowleft curvearrowright dagger daleth
dashleftarrow dashrightarrow dashv ddagger ddots delta Delta diagdown diagup diamond Diamond
diamondsuit digamma div divideontimes doteq Doteq doteqdot dotplus dotsb dotsc dotsi dotsm dotso
doublebarwedge doublecap doublecup downarrow Downarrow downdownarrows downharpoonleft
downharpoonright ell emptyset epsilon eqcirc eqsim eqslantgtr eqslantless equiv eta eth exists
fallingdotseq Finv flat forall frown Game gamma Gamma ge geq geqq geqslant gets gg ggg gggtr
gimel gnapprox gneq gneqq gnsim gt gtrapprox gtrdot gtreqless gtreqqless gtrless gtrsim gvertneqq
hbar heartsuit hookleftarrow hookrightarrow hslash iddots iiiint iiint iint Im imath in infty int
intercal intop iota jmath Join kappa lambda Lambda land langle lbrace lbrack lceil ldotp ldots le
leadsto leftarrow Leftarrow leftarrowtail leftharpoondown leftharpoonup leftleftarrows
leftrightarrow Leftrightarrow leftrightarrows leftrightharpoons leftrightsquigarrow
leftthreetimes leq leqq leqslant lessapprox lessdot lesseqgtr lesseqqgtr lessgtr lesssim lfloor
lgroup lhd ll llcorner Lleftarrow lll llless lmoustache lnapprox lneq lneqq lnot lnsim
longleftarrow Longleftarrow longleftrightarrow Longleftrightarrow longmapsto longrightarrow
Longrightarrow looparrowleft looparrowright lor lozenge lrcorner Lsh lt ltimes lvert lVert
lvertneqq maltese mapsto measuredangle mho mid models mp mu multimap nabla natural ncong ne
nearrow neg neq nexists ngeq ngeqq ngeqslant ngtr ni nleftarrow nLeftarrow nleftrightarrow
nLeftrightarrow nleq nleqq nleqslant nless nmid notChar notin nparallel nprec npreceq nrightarrow
nRightarrow nshortmid nshortparallel nsim nsubseteq nsubseteqq nsucc nsucceq nsupseteq nsupseteqq
ntriangleleft ntrianglelefteq ntriangleright ntrianglerighteq nu nvdash nvDash nVdash nVDash
nwarrow odot oiiint oiint oint ointop omega Omega omicron ominus oplus oslash otimes owns
parallel partial perp phi Phi pi Pi pitchfork pm prec precapprox preccurlyeq preceq precnapprox
precneqq precnsim precsim prime prod propto psi Psi rangle rbrace rbrack rceil Re restriction
rfloor rgroup rhd rho rightarrow Rightarrow rightarrowtail rightharpoondown rightharpoonup
rightleftarrows rightleftharpoons rightrightarrows rightsquigarrow rightthreetimes risingdotseq
rmoustache Rrightarrow Rsh rtimes rvert rVert S searrow setminus sharp shortmid shortparallel
sigma Sigma sim simeq smallfrown smallint smallsetminus smallsmile smile spadesuit sphericalangle
sqcap sqcup sqsubset sqsubseteq sqsupset sqsupseteq square star subset Subset subseteq subseteqq
subsetneq subsetneqq succ succapprox succcurlyeq succeq succnapprox succneqq succnsim succsim sum
supset Supset supseteq supseteqq supsetneq supsetneqq surd swarrow tau therefore theta Theta
thickapprox thicksim times to top triangle triangledown triangleleft trianglelefteq triangleq
triangleright trianglerighteq twoheadleftarrow twoheadrightarrow ulcorner unlhd unrhd uparrow
Uparrow updownarrow Updownarrow upharpoonleft upharpoonright uplus upsilon Upsilon upuparrows
urcorner varDelta varepsilon varGamma varkappa varLambda varnothing varOmega varphi varPhi varpi
varPi varpropto varPsi varrho varsigma varSigma varsubsetneq varsubsetneqq varsupsetneq
varsupsetneqq vartheta varTheta vartriangle vartriangleleft vartriangleright varUpsilon varXi
vdash vDash Vdash vdots vee veebar vert Vert Vvdash wedge wp wr xi Xi yen zeta
`.trim().split(/\s+/)
