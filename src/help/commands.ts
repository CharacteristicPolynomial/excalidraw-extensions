// Examples are also the actual input copied into the native text tool.
export const topics = [
  {
    title: "快速上手",
    entries: [
      ["文字混排", "面积是 $\\pi r^2$"],
      ["独立公式", "$$\\frac{a+b}{c}$$"],
      ["公式内的文字", "$\\text{速度}=\\frac{d}{t}$"],
      ["行内公式", "\\(a^2+b^2=c^2\\)"],
      ["跨行公式", "\\[\\sum_{k=1}^{n}k=\\frac{n(n+1)}{2}\\]"],
    ],
  },
  {
    title: "文字样式",
    intro: "正文和图表标签里无需加 $，命令可嵌套。",
    entries: [
      ["强调", "\\emph{重点 Focus}"],
      ["加粗", "\\textbf{结论}"],
      ["斜体", "\\textit{Example}"],
      ["等宽", "\\texttt{cache_key}"],
      ["下划线", "\\underline{必要条件}"],
      ["删除线", "\\sout{旧方案}"],
      ["文字颜色", "\\textcolor{#1971c2}{蓝色}"],
      ["组合样式", "\\textbf{注意}，$x>0$"],
    ],
  },
  {
    title: "基础写法",
    intro: "用花括号把多个字符放进同一个上标、下标或参数里。",
    entries: [
      ["上下标", "$x_{i+1}^{2}$"],
      ["分数", "$\\frac{a+b}{c}$"],
      ["根号与开方", "$\\sqrt{x}+\\sqrt[3]{y}$"],
      ["局部颜色", "$\\sqrt{\\textcolor{#6741d9}{\\pi}}$"],
      ["乘除与正负号", "$a\\times b\\div c\\pm d$"],
      ["括号自动伸缩", "$\\left(\\frac{a}{b}\\right)^2$"],
      ["绝对值与范数", "$\\lvert x\\rvert+\\lVert v\\rVert$"],
      ["中文和空格", "$\\text{测试 sdf}+1$"],
      ["间距", "$a\\,b\\quad c\\qquad d$"],
    ],
  },
  {
    title: "函数与微积分",
    entries: [
      ["三角函数", "$\\sin^2 x+\\cos^2 x=1$"],
      ["对数", "$\\log_a b=\\frac{\\ln b}{\\ln a}$"],
      ["求和与无穷", "$\\sum_{n=1}^{\\infty}\\frac{1}{n^2}$"],
      ["连乘", "$\\prod_{i=1}^{n} i=n!$"],
      ["极限", "$\\lim_{x\\to 0}\\frac{\\sin x}{x}=1$"],
      ["积分", "$\\int_0^1 x^2\\,dx=\\frac{1}{3}$"],
      ["多重积分", "$\\iint_D f(x,y)\\,dx\\,dy$"],
      ["偏导数", "$\\frac{\\partial f}{\\partial x}$"],
      ["梯度", "$\\nabla f$"],
    ],
  },
  {
    title: "矩阵与分段",
    intro: "用 & 分列，用两个反斜杠换行。多行源码用双美元符号或 \\[ 和 \\] 包住。",
    entries: [
      ["圆括号矩阵", "$$\\begin{pmatrix}a&b\\\\c&d\\end{pmatrix}$$"],
      ["方括号矩阵", "$$\\begin{bmatrix}1&0\\\\0&1\\end{bmatrix}$$"],
      ["行列式", "$$\\begin{vmatrix}a&b\\\\c&d\\end{vmatrix}$$"],
      ["分段函数", "$$f(x)=\\begin{cases}x & x\\ge 0\\\\-x & x<0\\end{cases}$$"],
      ["多行对齐", "$$\\begin{aligned}a&=b+c\\\\&=d\\end{aligned}$$"],
      ["二项式系数", "$\\binom{n}{k}$"],
    ],
  },
  {
    title: "字母与标记",
    entries: [
      ["希腊字母", "$\\alpha+\\beta=\\gamma$"],
      ["圆周率与变体", "$\\pi\\quad\\Pi\\quad\\varpi$"],
      ["角度", "$\\angle ABC=90^\\circ$"],
      ["向量", "$\\vec{v}=\\overrightarrow{AB}$"],
      ["重音与均值", "$\\hat{x}\\quad\\bar{x}\\quad\\dot{x}$"],
      ["粗体", "$\\mathbf{v}$"],
      ["双线体", "$x\\in\\mathbb{R}$"],
      ["花体", "$\\mathcal{F}(x)$"],
    ],
  },
  {
    title: "关系与集合",
    entries: [
      ["比较", "$a\\le b\\ne c\\ge d$"],
      ["近似与恒等", "$x\\approx y\\quad a\\equiv b$"],
      ["属于与空集", "$x\\in A\\quad B\\ne\\emptyset$"],
      ["集合运算", "$A\\cap B\\subseteq A\\cup B$"],
      ["逻辑量词", "$\\forall x\\,\\exists y$"],
      ["箭头与推导", "$a\\to b\\Rightarrow c$"],
      ["等价", "$P\\iff Q$"],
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
