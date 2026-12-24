package com.x0x3rq.dailybreach;

/** Una de las 5 noticias destacadas que muestra el widget. */
final class WidgetStory {
    final String id;
    final String title;
    final String summary;
    final String source;
    final String relevance;
    final String category;
    final String url;

    WidgetStory(String id, String title, String summary, String source, String relevance, String category, String url) {
        this.id = id;
        this.title = title;
        this.summary = summary;
        this.source = source;
        this.relevance = relevance;
        this.category = category;
        this.url = url;
    }
}
