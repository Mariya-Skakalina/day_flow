from html.parser import HTMLParser

import nh3


ALLOWED_TAGS = {
    "p", "br", "strong", "em", "u", "s", "h1", "h2", "h3", "ul", "ol", "li",
    "blockquote", "a", "pre", "code", "table", "thead", "tbody", "tr", "th", "td",
    "img", "label", "input", "span", "div",
}
ALLOWED_ATTRIBUTES = {
    "a": {"href", "target"},
    "img": {"src", "alt", "title"},
    "ul": {"data-type"},
    "li": {"data-type", "data-checked"},
    "input": {"type", "checked", "disabled"},
    "span": {"class"},
    "td": {"colspan", "rowspan"},
    "th": {"colspan", "rowspan"},
}


class TextExtractor(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        if data.strip():
            self.parts.append(data.strip())


def sanitize_note_html(value: str) -> tuple[str, str]:
    cleaned = nh3.clean(
        value or "",
        tags=ALLOWED_TAGS,
        attributes=ALLOWED_ATTRIBUTES,
        url_schemes={"http", "https", "mailto"},
        link_rel="noopener noreferrer",
    )
    parser = TextExtractor()
    parser.feed(cleaned)
    return cleaned, " ".join(parser.parts)
