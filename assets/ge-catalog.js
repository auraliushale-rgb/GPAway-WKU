(() => {
  'use strict'

  // Kean's approved GE distribution list, updated September 2019.
  const groups = [
    ['GEHU', '人文学科', `
AH 1700|艺术史：史前至中世纪
AH 1701|艺术史：文艺复兴至现代
ASL 1102*|美国手语 II
CHIN 1102*|基础汉语 II
CHIN 2102*|中级汉语 II
ENG 2403**|世界文学
FA 1000|艺术导论
FA 2150|数字多媒体艺术
FA 2300|视觉思维
FA 2950|艺术与手工艺的创意构思
FREN 1102*|基础法语 II
FREN 2102*|中级法语 II
GERM 1102*|基础德语 II
GERM 2102*|中级德语 II
HEBR 1102*|初级希伯来语 II
HEBR 2102*|中级希伯来语 II
ID 1300|女性研究导论
ID 1500|批判性阅读与社区
ID 3230|图像解读
ITAL 1102*|基础意大利语 II
ITAL 2102*|中级意大利语 II
MUS 1000|音乐概论
MUS 1050|音乐基础
MUS 1051|学前至五年级课堂音乐
MUS 2201|音乐史 I
MUS 2202|音乐史 II
MUS 2220|音乐与世界文化
MUS 2950|音乐治疗导论
PHIL 1100|哲学导论
PHIL 2300|伦理学导论
PHIL 2505|批判性思维
PORT 1102*|基础葡萄牙语 II
PORT 2102*|中级葡萄牙语 II
REL 1700|世界宗教导论
REL 2700|东方宗教
REL 2702|西方宗教
SPAN 1102*|基础西班牙语 II
SPAN 2102*|中级西班牙语 II
THE 1100|表演 I
THE 1000|戏剧导论
    `],
    ['GESS', '社会科学', `
ANTH 1800|文化人类学
ANTH 1900|考古学导论
ANTH 2805|电影中的非洲世界经验
ECO 1000|经济议题
ECO 1020|经济学原理 I
ECO 1021|经济学原理 II
ES 1010|世界地理
HIST 1062**|世界历史
ID 1350|环境伦理学
ID 2415|群体沟通
PS 1010|政治学导论
PS 2100|美国政府与政治
PS 2300|比较政治学导论
PS 2400|国际关系导论
PSY 1000|普通心理学
PSY 1005|普通心理学（荣誉）
SOC 1000|社会学导论
SOC 1001|社会学导论（荣誉）
SOC 2052|社会研究方法
SOC 2100|家庭社会学
SOC 2300|美国种族与族群
SOC 2500|全球研究导论
    `],
    ['GESM', '数学与计算机科学', `
CPS 1032|微型计算机应用
CPS 1231|计算机科学基础
MATH 1010|数学基础
MATH 1016|统计学
MATH 1030|问题求解
MATH 1054|预备微积分
    `],
    ['GESM', '四学分实验科学', `
BIO 1000|生物学原理
BIO 2402|人体生理学与解剖学
CHEM 1030|化学基础（与下列实验配套）
CHEM 1030L|化学基础实验
CHEM 1010|化学预备课程
CHEM 1083|化学 I
CHEM 1084|化学 II
ENV 1100|环境科学导论
ES 1100|天文学导论
ES 1200|地质学导论
ES 1300|气象学导论
PHYS 2091|普通物理学 I
PHYS 2092|普通物理学 II
PHYS 2095|物理学 I
PHYS 2096|物理学 II
    `],
    ['GESM', '三学分非实验科学', `
BIO 1200|生物学与社会
CHEM 1200|生活中的化学
ES 1000|观测地球
FSC 1000|法庭科学导论
ID 1400|现代社会中的计算技术
PHYS 1050|能源、物理与环境
SUST 1000|可持续性科学导论
    `]
  ]

  const dialog = document.getElementById('ge-catalog-dialog')
  const list = document.getElementById('ge-catalog-groups')
  document.getElementById('ge-catalog-open').addEventListener('click', () => {
    if (dialog.open) return
    if (!list.firstElementChild) {
      list.innerHTML = groups.map(([code, label, courses], index) => `
        <section class="ge-group" aria-labelledby="ge-group-${index}">
          <h3 id="ge-group-${index}">${label} <span>${code}</span></h3>
          <ul class="ge-grid" role="list">
            ${courses.trim().split('\n').map(row => {
              const [number, title] = row.split('|')
              return `<li><strong>${title}</strong><span>${number}</span></li>`
            }).join('')}
          </ul>
        </section>
      `).join('')
    }
    const body = dialog.querySelector('.dialog-body')
    window.__gpawayOpenDialog(dialog)
    body.scrollTop = 0
    GPAwayMotion.stagger(list, '.ge-grid > li')
  })
})()
