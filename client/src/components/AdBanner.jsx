import React from 'react';

const AdBanner = ({ placement = 'default', version = '2' }) => {
  const src = `/ad.html?slot=${encodeURIComponent(placement)}&v=${encodeURIComponent(version)}`;

  return (
    <div
      data-ad-placement={placement}
      style={{
        margin: '10px 0 20px 0',
        width: '100%',
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        background: 'rgba(255,255,255,0.03)',
        borderRadius: '15px',
        overflow: 'hidden',
        minHeight: '260px',
        padding: '10px 0',
      }}
    >
      <iframe
        key={src}
        src={src}
        style={{
          width: '300px',
          height: '250px',
          border: 'none',
          overflow: 'hidden',
          flexShrink: 0,
        }}
        scrolling="no"
        title={`Advertisement - ${placement}`}
      />
    </div>
  );
};

export default AdBanner;
