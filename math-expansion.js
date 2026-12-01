// Original supplemental SAT-style Math questions for the workbench.
const bank = [];
const add = (id, skill, difficulty, prompt, choices, answer, explanation, image = '', imageAlt = '') =>
  bank.push({ id: `math-extra-${id}`, skill, difficulty, prompt, choices, answer, explanation, ...(rationales[id] ? { rationales: rationales[id] } : {}), ...(image ? { image, imageAlt } : {}) });

// Empty entries mark the correct choice; its item-level explanation remains the rationale.
const rationales = {
  'alg-002': ['','Combines the constant terms as though −15 + 4 were −1; the sum is −11.','Subtracts 4 instead of adding it after distributing: −15 + 4 = −11.','Multiplies 3 by 2x incorrectly; 3(2x) = 6x.'],
  'alg-004': ['Uses +2 for the slope, reversing its given sign.','','Uses −6 as the y-intercept, although the intercept is +6.','Swaps the slope and intercept; the coefficient of x is −2 and the constant is 6.'],
  'alg-005': ['Treats the fixed fee as the per-hour rate; the rate is 2.5 dollars per hour.','Reads 18 as a duration instead of a dollar amount.','','Treats the fixed fee as a count rather than a cost.'],
  'alg-006': ['A sign or distribution error can produce 2; expanding gives 4t + 12 = 2t + 18.','','Stops at 2t = 6 without dividing both sides by 2.','Adds the coefficients and constants instead of isolating t.'],
  'alg-008': ['','Swaps the fixed monthly fee and per-text rate.','Multiplies the fixed monthly charge by the number of texts.','Uses the bill limit as a coefficient and reverses the comparison; the fixed fee and text charges must total less than 50.'],
  'alg-009': ['Divides 42 by a value other than 7; 42 ÷ 7 = 6.','','Uses 56 ÷ 7, multiplying q by 4 instead of 3.','Adds 7 and 42 instead of dividing 42 by 7.'],
  'alg-011': ['Multiplies the initial amount by elapsed time; only the drain rate is multiplied by m.','Reverses the subtraction and makes the initial amount negative.','','Treats the drain as 7 times the amount remaining, rather than 7 liters per minute.'],
  'adv-001': ['Evaluates only 3² and omits the +2(3) term.','Adds 2(3) to 3² incorrectly; 9 + 6 = 15.','','Adds an extra 3 to the correct value.'],
  'adv-002': ['','Changes the sign of the middle term; 2x − 4x = −2x.','Omits the two cross-products, 2x and −4x.','Multiplies −4 by 2 as though the product were positive.'],
  'adv-005': ['Uses the constant 36 itself instead of its square root, 6.','','Uses an unrelated coefficient; the middle term is twice the square root of 36.','Confuses the constant term with the coefficient of x.'],
  'adv-006': ['Uses 0.06 as the full growth multiplier and omits the original 100%.','','Models a repeated percent increase as a fixed amount added each year.','Adds 6 to the initial population and multiplies by t instead of applying 6% growth each year.'],
  'adv-008': ['Forgets the +1 in the exponent and sets x = 2.','','Adds 1 to 4 instead of solving x + 1 = 4.','Sets x equal to the exponent 4 without subtracting 1.'],
  'adv-009': ['Confuses the vertex’s x-coordinate, 3, with the function’s minimum output.','Ignores the +2 vertical shift; the squared term can reach 0, so the minimum output is 2.','','Uses the vertex’s x-coordinate as the minimum value.'],
  'adv-011': ['Uses 2 instead of 3 as the exponent because 27 = 3³.','','Interchanges the base 3 and exponent coefficient 2.','Treats 2x as x²; matching powers with base 3 gives 2x = 3.'],
  'data-002': ['Selects the second value instead of the middle, third value.','Calculates the mean (7) rather than the median.','','Chooses the largest value instead of the middle value.'],
  'data-004': ['','Changes the original ratio when simplifying; 42/70 reduces to 3/5.','Uses 70/42 rather than the fraction 42/70 before simplifying.','Does not preserve the ratio 42/70 when reducing the fraction.'],
  'data-005': ['Assumes adding one high value leaves the mean unchanged.','','Divides the new sum by the wrong count; there are six values after the addition.','Uses the total sum, 80, as the mean instead of dividing by six.'],
  'data-007': ['Uses 60/300, the increase divided by the ending amount, instead of the starting amount.','','Reports the 60 mm change as a percent without dividing by April’s 240 mm.','Reports May’s total as a percentage of April, rather than the percentage increase.'],
  'data-008': ['Treats an observed association as proof that practice caused each score to rise.','','Reverses the stated direction and claims scores determine practice time.','Contradicts the strong positive association described in the prompt.'],
  'data-009': ['Divides by 5 instead of the stated 3 hours.','Subtracts a quantity instead of dividing distance by time.','','Divides by a value other than the 3-hour travel time.'],
  'data-011': ['The sum is 72, so 22 results from adding or dividing incorrectly.','','Overstates the average; the total 72 divided by 3 is 24.','Reports the total number sold, not the mean per day.'],
  'geo-001': ['Adds length and width rather than multiplying them for area.','Uses an unrelated product; 11 × 4 = 44.','','Uses a value larger than the product of the side lengths.'],
  'geo-002': ['Uses the radius, 5, in C = 2πr but omits the factor 2.','','Doubles the correct circumference.','Uses πd², a formula that is not circumference.'],
  'geo-004': ['Subtracts only one of the given angles from 180°.','','Subtracts the two angles incorrectly.','Subtracts too little from 180°; 180 − 48 − 67 = 65°.'],
  'geo-005': ['Uses radius × height and omits π and the second radius factor.','Omits one factor of radius in r².','','Uses πr²h, the cylinder formula, without the cone’s one-third factor.'],
  'geo-008': ['Applies the linear factor for circumference instead of squaring the radius factor for area.','','Adds a factor instead of using A ∝ r².','Applies a cubic scaling rule; area scales with the square of the radius.'],
  'geo-010': ['Multiplies only 2 × 7 and omits the dimension 5.','Multiplies 5 × 7 but omits the dimension 2.','','Doubles the product of all three dimensions.'],
  'geo-012': ['Uses a formula that omits most of the radius-squared contribution.','Does not apply the cone’s one-third factor to πr²h.','','Uses πr²h, the cylinder formula, rather than one-third of that value.'],
};

// Algebra: 12 items, including two student-produced responses.
add('alg-001','Algebra','easy','Solve 5x - 9 = 26. What is x?',[],'7','Add 9 to obtain 5x = 35, then divide by 5.');
add('alg-002','Algebra','easy','Which expression is equivalent to 3(2x - 5) + 4?', ['6x - 11','6x - 1','6x - 19','5x - 11'],'A','Distribute to get 6x - 15 + 4 = 6x - 11.');
add('alg-003','Algebra','medium','A theater sells adult tickets for $14 and student tickets for $9. A group buys 18 tickets for $207. How many are adult tickets?',[],'9','Let a be adult tickets: 14a + 9(18-a) = 207, so 5a = 45 and a = 9.');
add('alg-004','Algebra','easy','A line has slope -2 and y-intercept 6. Which equation represents it?', ['y = 2x + 6','y = -2x + 6','y = -2x - 6','y = 6x - 2'],'B','In y = mx + b, m = -2 and b = 6.');
add('alg-005','Algebra','medium','The function C(n) = 18 + 2.5n gives the cost, in dollars, of renting a bike for n hours. What does 18 represent?', ['The hourly charge','The cost for 18 hours','The initial fee before hourly charges','The number of bikes'],'C','The constant term is the fixed fee.');
add('alg-006','Algebra','medium','For what value of t does 4(t + 3) = 2t + 18?', ['2','3','6','9'],'B','4t + 12 = 2t + 18, so 2t = 6 and t = 3.');
add('alg-007','Algebra','hard','The system y = 3x - 4 and y = -x + 12 has solution (x,y). What is x?',[],'4','Set 3x - 4 = -x + 12; then 4x = 16 and x = 4.');
add('alg-008','Algebra','medium','A phone plan costs $32 per month plus $0.08 per text. Which inequality gives the number t of texts for a bill under $50?', ['32 + 0.08t < 50','0.08 + 32t < 50','32t + 0.08 < 50','32 + 50t < 0.08'],'A','The fixed charge plus the per-text charge must be less than 50.');
add('alg-009','Algebra','easy','If 7p = 3q and q = 14, what is p?', ['4','6','8','9'],'B','7p = 42, so p = 6.');
add('alg-010','Algebra','hard','A line passes through (2,1) and (8,16). What is its slope?',[],'2.5','Slope = (16 - 1)/(8 - 2) = 15/6 = 2.5.');
add('alg-011','Algebra','medium','A water tank contains 120 liters and drains at 7 liters per minute. Which expression gives the liters remaining after m minutes?', ['120m - 7','7m - 120','120 - 7m','7(120 - m)'],'C','Subtract 7 liters for each elapsed minute from the initial 120.');
add('alg-012','Algebra','hard','If 2x + 3y = 19 and x = 5, what is y?', [],'3','10 + 3y = 19 gives y = 3.');

// Advanced Math: 12 items, including two numeric responses.
add('adv-001','Advanced Math','easy','If f(x) = x² + 2x, what is f(3)?',['9','12','15','18'],'C','f(3) = 9 + 6 = 15.');
add('adv-002','Advanced Math','medium','Which expression is equivalent to (x - 4)(x + 2)?',['x² - 2x - 8','x² + 6x - 8','x² - 8','x² - 2x + 8'],'A','Multiply: x² + 2x - 4x - 8 = x² - 2x - 8.');
add('adv-003','Advanced Math','medium','The equation x² - 10x + k = 0 has a solution x = 4. What is k?',[],'24','Substitution gives 16 - 40 + k = 0, so k = 24.');
add('adv-004','Advanced Math','easy','For g(x) = 4(2)^x, what is g(0)?',[],'4','Since 2⁰ = 1, g(0) = 4.');
add('adv-005','Advanced Math','hard','The expression x² + bx + 36 is a perfect square trinomial, and b is positive. What is b?',['6','12','18','36'],'B','(x + 6)² = x² + 12x + 36.');
add('adv-006','Advanced Math','medium','A population of 500 grows by 6% each year. Which expression models its size after t years?',['500(0.06)^t','500(1.06)^t','500 + 6t','506t'],'B','A 6% increase multiplies the population by 1.06 each year.');
add('adv-007','Advanced Math','hard','The zeros of x² - 5x - 14 are r and s. What is r + s?',[],'5','For ax² + bx + c, the sum of roots is -b/a = 5.');
add('adv-008','Advanced Math','easy','Which value of x satisfies 2^(x+1) = 16?',['2','3','4','5'],'B','16 = 2⁴, so x + 1 = 4 and x = 3.');
add('adv-009','Advanced Math','medium','The function h(x) = (x - 3)² + 2 has what minimum value?',['-3','0','2','3'],'C','A squared quantity is at least zero, so the minimum is 2.');
add('adv-010','Advanced Math','hard','If p(x) = x³ - 2x² + ax + 6 and p(2) = 0, what is a?',[],'-3','8 - 8 + 2a + 6 = 0, so a = -3.');
add('adv-011','Advanced Math','medium','The equation 3^(2x) = 27 is equivalent to which equation?',['2x = 2','2x = 3','3x = 2','x² = 3'],'B','27 = 3³; equal bases imply 2x = 3.');
add('adv-012','Advanced Math','hard','If (x + 1)/(x - 2) = 3 and x ≠ 2, what is x?',[],'3.5','x + 1 = 3x - 6, so 7 = 2x and x = 3.5.');

// Problem-Solving and Data Analysis: 12 items, including two numeric responses.
add('data-001','Problem-Solving and Data Analysis','easy','A $80 jacket is discounted by 25%. What is the sale price?',[],'60','The discount is 0.25(80) = 20; 80 - 20 = 60.');
add('data-002','Problem-Solving and Data Analysis','easy','The data set is 3, 5, 8, 8, 11. What is its median?',['5','7','8','11'],'C','The middle value of the ordered list is 8.');
add('data-003','Problem-Solving and Data Analysis','medium','A recipe uses 4 cups of flour for 10 servings. At this rate, how many cups are needed for 25 servings?',[],'10','The scale factor is 25/10 = 2.5, and 4(2.5) = 10.');
add('data-004','Problem-Solving and Data Analysis','medium','In a survey, 42 of 70 respondents prefer the bus. What fraction of respondents is this in simplest form?',['3/5','2/3','5/7','7/12'],'A','42/70 reduces by 14 to 3/5.');
add('data-005','Problem-Solving and Data Analysis','hard','A sample has mean 12. If a value of 20 is added to the five existing values, what is the new mean?',['12','13 1/3','14','16'],'B','The original sum is 5(12) = 60; the new mean is 80/6 = 13 1/3.');
add('data-006','Problem-Solving and Data Analysis','easy','A bag has 5 green and 3 yellow marbles. What is the probability of drawing a yellow marble?',[],'3/8','There are 3 yellow out of 8 total marbles.');
add('data-007','Problem-Solving and Data Analysis','medium','A town recorded 240 mm of rain in April and 300 mm in May. By what percent did rainfall increase?',['20%','25%','60%','125%'],'B','The increase is 60; 60/240 = 0.25 = 25%.');
add('data-008','Problem-Solving and Data Analysis','hard','A scatterplot shows a strong positive association between weekly practice time and performance score. Which conclusion is justified?',['More practice caused every score to rise.','Higher practice time tended to occur with higher scores in this group.','Scores determine the number of practice hours.','The variables have no relationship.'],'B','Association describes a tendency and alone does not establish causation.');
add('data-009','Problem-Solving and Data Analysis','easy','A car travels 150 kilometers in 3 hours at a constant rate. What is its speed in kilometers per hour?',['30','45','50','60'],'C','150 ÷ 3 = 50 kilometers per hour.');
add('data-010','Problem-Solving and Data Analysis','medium','A 5-liter solution is 12% salt. How many liters of salt does it contain?',[],'0.6','0.12(5) = 0.6 liter.');
add('data-011','Problem-Solving and Data Analysis','hard','A store sold 18, 24, and 30 notebooks on three days. What was the mean number sold per day?',['22','24','26','72'],'B','(18 + 24 + 30)/3 = 24.');
add('data-012','Problem-Solving and Data Analysis','medium','A table lists the number of seedlings by tray: Tray A, 12; Tray B, 18; Tray C, 15. How many seedlings were recorded in all?',[],'45','12 + 18 + 15 = 45.');

// Geometry and Trigonometry: 12 items, including two numeric responses and an accessible diagram.
const triangle = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 240 150"><path d="M30 125 L210 125 L150 35 Z" fill="none" stroke="#17324d" stroke-width="4"/><path d="M195 125 L195 110 L210 110" fill="none" stroke="#17324d" stroke-width="3"/><text x="85" y="145" font-size="15">12</text><text x="170" y="75" font-size="15">13</text><text x="28" y="70" font-size="15">h</text></svg>');
add('geo-001','Geometry and Trigonometry','easy','A rectangle has length 11 and width 4. What is its area?',['15','30','44','60'],'C','Area = length × width = 11 × 4 = 44.');
add('geo-002','Geometry and Trigonometry','medium','A circle has diameter 10. What is its circumference in terms of π?',['5π','10π','20π','100π'],'B','Circumference = πd = 10π.');
add('geo-003','Geometry and Trigonometry','medium','In the right triangle shown, the hypotenuse is 13 and one leg is 12. What is h?',[],'5','By the Pythagorean theorem, h² + 12² = 13², so h² = 25 and h = 5.',triangle,'Right triangle with perpendicular legs labeled h and 12, and hypotenuse labeled 13.');
add('geo-004','Geometry and Trigonometry','easy','Two angles of a triangle measure 48° and 67°. What is the third angle?',['55°','65°','75°','85°'],'B','Triangle angles total 180°; 180 - 48 - 67 = 65°.');
add('geo-005','Geometry and Trigonometry','medium','A cylinder has radius 3 and height 8. What is its volume in terms of π?',['24π','48π','72π','96π'],'C','V = πr²h = π(9)(8) = 72π.');
add('geo-006','Geometry and Trigonometry','hard','A 10-foot ladder reaches 8 feet up a vertical wall. How far is the ladder’s base from the wall, in feet?',[],'6','The horizontal distance is √(10² - 8²) = √36 = 6 feet.');
add('geo-007','Geometry and Trigonometry','easy','A square has area 81 square centimeters. What is its perimeter in centimeters?',[],'36','Each side is √81 = 9 cm; perimeter is 4(9) = 36 cm.');
add('geo-008','Geometry and Trigonometry','medium','A circle’s radius is doubled. By what factor does its area change?',['2','4','6','8'],'B','Area depends on r², so doubling the radius multiplies area by 2² = 4.');
add('geo-009','Geometry and Trigonometry','hard','In a right triangle, sin θ = 5/13. If the side opposite θ is 10, what is the hypotenuse?',[],'26','5/13 = 10/c, so c = 26.');
add('geo-010','Geometry and Trigonometry','easy','A rectangular prism measures 2 by 5 by 7 units. What is its volume?',['14','35','70','140'],'C','Volume = 2 × 5 × 7 = 70 cubic units.');
add('geo-011','Geometry and Trigonometry','medium','The endpoints of a diameter of a circle are (-2, 3) and (6, 3). What is the circle’s radius?',[],'4','The diameter is the horizontal distance 8, so the radius is 4.');
add('geo-012','Geometry and Trigonometry','hard','A cone has radius 4 and height 9. What is its volume in terms of π?',['12π','36π','48π','144π'],'C','V = (1/3)πr²h = (1/3)π(16)(9) = 48π.');

export const MATH_EXPANSION = bank;
