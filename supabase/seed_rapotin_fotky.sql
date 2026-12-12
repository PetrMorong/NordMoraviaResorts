set portal.tenant = 'nmr';   -- provozovatel, kterému data patří (migrace 014)
-- Fotky apartmánů Rapotína z Cloudinary (veřejné marketingové fotky). Spustit po migraci 011 a seed_rapotin_jednotky.sql.
-- Přiřazení podle shodných názvů souborů ve složkách „byt N“ na Google Disku. První fotka je hlavní.
-- Doplní jen byty bez fotek, takže nepřepíše nic, co už někdo nahrál v portálu.
update public.jednotky j set fotky = x.fotky
from (select '267/' || n as oznaceni, array_agg('https://res.cloudinary.com/morireality/image/upload/v1/Rapotin/' || f || '.jpg' order by poradi) as fotky
  from (values
    (1, array['DSC02565-HDR_1_-min_mnuwxp','DSC02526-HDR_1_-min_yoj7ld','DSC02532-HDR_1_-min_ucxuqw','DSC02562-HDR_1_-min_anfzzt','DSC02535-HDR_1_-min_ocr3xn','DSC02546-HDR-2_1_-min_yg0iwq']),
    (3, array['DSC00809-HDR-min_ubagg2']),
    (4, array['LL401874-HDR-min_scd0ze','LL401871-HDR-min_xebt5g','LL401859-HDR-min_nek2e6','LL401868-HDR-min_gq9x36','LL401865-HDR-min_yqr64i','LL401877-HDR-min_e4p2ju','LL401880-HDR-min_juvmc1','LL401883-HDR-min_kjjeob','LL401901-HDR-min_vdyi04']),
    (19, array['DSC01033-HDR_xqgb3o','DSC01039-HDR_p5ajcn','DSC01048-HDR_jpvgpx','DSC01030-HDR_quwkmw','DSC01021-HDR_sjltk5','DSC01089-min_m0bofk']),
    (20, array['DSC00976-HDR_oz08jg','DSC00973-HDR_nmtaqc','DSC00997-HDR_kqgpps','DSC00982-HDR_clmeae','DSC00991-HDR_lgghum','DSC00949-HDR_weuqv8'])
  ) as t(n, soubory), unnest(soubory) with ordinality as s(f, poradi) group by n) x
where j.objekt_id = 'rapotin' and j.oznaceni = x.oznaceni and j.fotky = '{}';
