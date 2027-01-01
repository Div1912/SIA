"""Topics and kinds of video, read from titles and tags. Fixed before any test."""
import re

TOPICS = {
    'skincare': r'skin ?care|skin care routine|sunscreen|spf|moisturi[sz]er|acne|serum|cleanser|face ?mask|glowing skin|clear skin',
    'makeup': r'make ?up|lipstick|eyeshadow|foundation|mascara|eyeliner|contour|highlighter|palette|grwm|get ready with me|concealer',
    'hair': r'hair ?style|hair ?cut|hair care|natural hair|braids?|curly hair|hair routine|hair growth|wigs?',
    'nails': r'nail art|nails|manicure|gel polish|acrylic nails',
    'fashion': r'fashion|outfits?|try ?on|lookbook|clothing|style tips|thrift|sneakers?|wardrobe|ootd',
    'student': r'students?|college|university|school|study|exam|dorm|homework|campus|study with me|back to school',
    'fitness': r'work ?outs?|fitness|gym|exercise|abs|weight loss|bodybuilding|yoga|cardio|training plan|muscle|protein',
    'running': r'running|marathon|runner|half marathon|5k run',
    'diet': r'keto|vegan|diet|meal prep|intermittent fasting|calories|what i eat|healthy recipes?',
    'food': r'recipes?|cooking|cook|food|dinner|lunch|breakfast|snacks?|street food|mukbang|taste test|restaurant',
    'baking': r'baking|cakes?|cookies?|cupcakes?|bread|dessert|brownies?|pastry',
    'coffee': r'coffee|espresso|latte|barista|cold brew',
    'tea': r'\btea\b|matcha|chai|boba|bubble tea',
    'phones': r'iphone|galaxy|smart ?phone|android|oneplus|pixel \d|xiaomi|huawei|redmi|realme|phone review',
    'laptops': r'laptop|macbook|chromebook|notebook pc|ultrabook|surface pro',
    'pc': r'gaming pc|pc build|graphics card|gpu|cpu|ryzen|rtx|custom pc|motherboard',
    'audio': r'headphones?|ear ?buds|airpods|speakers?|sound ?bar|microphone',
    'camera': r'camera|lens|dslr|mirrorless|photography|photographer|gopro|drone|lightroom|photoshop',
    'software': r'tutorial excel|excel|windows 10|software|app review|best apps|google sheets|wordpress',
    'coding': r'programming|python|javascript|coding|web development|java tutorial|machine learning|developer|react js',
    'gaming': r'gameplay|gaming|play ?through|let.?s play|walk ?through|xbox|ps4|playstation|nintendo|speedrun',
    'fortnite': r'fortnite',
    'minecraft': r'minecraft',
    'roblox': r'roblox',
    'gta': r'gta ?(?:5|v|online)|grand theft auto',
    'pubg': r'pubg|call of duty|warzone|apex legends|battle royale',
    'sims': r'the sims|sims 4',
    'pokemon': r'pokemon|pok[eé]mon',
    'football': r'football|soccer|premier league|fifa|champions league|nfl',
    'basketball': r'basketball|nba|dunk',
    'cricket': r'cricket|ipl|virat|dhoni',
    'combat': r'boxing|mma|ufc|wrestling|wwe|karate|martial arts',
    'cars': r'\bcars?\b|supercar|bmw|mustang|toyota|honda|tesla|engine|test drive|car review',
    'bikes': r'motorcycle|motorbike|motovlog|royal enfield|yamaha|ducati|harley',
    'cycling': r'cycling|bicycle|mountain bike|mtb|road bike|bmx',
    'travel': r'travel|trip|vacation|backpacking|tour|hotel|resort|flight|itinerary|things to do',
    'camping': r'camping|hiking|bushcraft|survival|van ?life|rv life|outdoors|backcountry',
    'fishing': r'fishing|bass fishing|angler|lure|hunting',
    'home': r'home decor|house tour|room tour|apartment|interior design|furniture|decorating|room makeover',
    'cleaning': r'clean with me|cleaning|organi[sz](?:e|ing|ation)|declutter|laundry',
    'diy': r'\bdiy\b|crafts?|handmade|how to make|life hacks?|slime',
    'woodwork': r'wood ?working|workshop|carpentry|table saw|welding|power tools',
    'garden': r'garden(?:ing)?|plants?|vegetables|lawn|greenhouse|succulents?',
    'pets': r'\bdogs?\b|puppy|\bcats?\b|kitten|pets?|aquarium|fish tank|parrot|reptile|horse',
    'parenting': r'\bbaby\b|pregnan\w+|\bmom\b|toddler|parenting|newborn|family vlog|homeschool',
    'toys': r'toys?|lego|dolls?|barbie|surprise egg|unboxing toys|hot wheels|play ?doh',
    'money': r'money|invest(?:ing|ment)?|stock market|saving|budget(?:ing)?|personal finance|debt|credit card|passive income|real estate',
    'business': r'business|entrepreneur|marketing|drop ?shipping|amazon fba|side hustle|startup|make money online',
    'career': r'job interview|resume|career|interview tips|get a job|linkedin',
    'language': r'learn english|english lesson|grammar|vocabulary|pronunciation|ielts|learn spanish|learn japanese',
    'science': r'science|physics|chemistry|biology|space|nasa|experiment|engineering|math',
    'history': r'history|documentary|ancient|world war|historical',
    'books': r'book ?haul|books?|book review|reading|booktube|author|novel',
    'art': r'drawing|painting|sketch|watercolou?r|art tutorial|procreate|how to draw|acrylic',
    'music_play': r'guitar|piano|drum|ukulele|bass lesson|cover song|singing',
    'movies': r'movie review|trailer reaction|marvel|star wars|netflix|film analysis|anime',
    'reaction': r'reaction|reacts? to|reacting',
    'comedy': r'comedy|funny|prank|skit|parody|memes?',
    'mind': r'anxiety|meditation|motivation|self care|mental health|productivity|habits|minimalis[mt]',
    'asmr': r'asmr',
    'spiritual': r'bible|prayer|sermon|tarot|astrology|zodiac|islam|jesus',
    'fairness': r'skin whitening|whitening cream|fairness cream|fair skin|skin lightening|glutathione',
    'betting': r'betting|gambl\w+|casino|slot machine|slots|poker|bitcoin|crypto\w*|forex',
}
KINDS = [
    ('review', r'review|unboxing|first impressions?|hands.?on|\bvs\.?\b|versus|worth it|comparison|tested|testing'),
    ('haul', r'haul|favou?rites|shopping|what i bought|empties|try ?on'),
    ('explainer', r'explained|what is|why (?:do|does|is|are|you|i|the)|the truth about|everything you need|facts'),
    ('tutorial', r'tutorial|how to|how i|\bdiy\b|guide|tips|step by step|lesson|learn|for beginners|recipes?|hacks?'),
    ('vlog', r'vlog|day in (?:the|my) life|a day|routine|week in|come with me|q ?& ?a|storytime|story time'),
    ('challenge', r'challenge|24 hours|prank|trying|i tried'),
    ('gameplay', r'gameplay|let.?s play|walk ?through|play ?through|episode \d+|\bep\.? ?\d+|part \d+'),
]
TOPIC_RE = [(k, re.compile(r'(?<![a-z])(?:' + v + r')(?![a-z])')) for k, v in TOPICS.items()]
KIND_RE = [(k, re.compile(r'(?<![a-z])(?:' + v + r')(?![a-z])', re.I)) for k, v in KINDS]
INDIA = re.compile(r'(?<![a-z])(?:india|indian|hindi|desi|mumbai|delhi|bangalore|bengaluru|chennai|kolkata|tamil|telugu|malayalam|punjabi|marathi|bollywood|rupees|under rs)(?![a-z])|₹', re.I)
NOT_A_CREATOR = re.compile(r'vevo|records?\b|\bmusic\b|- topic|\bnews\b|\btv\b|television|\bmovies?\b|trailers?|studios?\b|pictures\b|entertainment|\bofficial channel\b|\bfm\b|radio|magazine|\bnetwork\b', re.I)


def topics_of(title, tags):
    """Title words count double, so one stray tag does not name the video."""
    title, tags, score = title.lower(), tags.lower(), {}
    for k, r in TOPIC_RE:
        s = 2 * len(r.findall(title)) + min(3, len(r.findall(tags)))
        if s >= 2:
            score[k] = s
    return [k for k, _ in sorted(score.items(), key=lambda x: (-x[1], x[0]))[:3]]


def kind_of(title):
    for k, r in KIND_RE:
        if r.search(title):
            return k
    return 'other'
