create table paragraphs (id int4 primary key, body text not null);
create table topic_texts (id int4 primary key, para_ids bytea not null);
create table charts (chart_key int4 primary key, ms text,
  overview int4 not null, personality int4 not null, love int4 not null, career int4 not null,
  wealth int4 not null, health int4 not null, family int4 not null, children int4 not null,
  move int4 not null, friends int4 not null, home int4 not null, spirit int4 not null, parents int4 not null);
